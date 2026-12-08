import { SubscriptionSimulator } from "../src/SubscriptionSimulator";
import { WebSocketWithId } from "../../../../utils/database-params";
import {
  DataContentMessage,
  ErrorMessage,
  StatusMessage,
  SubscribeMessageType,
  UnsubscribeMessageType,
} from "../../../../router/utils/NewMessage";
import { IoTDBSession } from "../src/IoTDBSession";

jest.mock("../config/database-params", () => ({
  ...jest.requireActual("../config/database-params"),
  databaseConfig: {
    iotdbHost: "mock-host",
    iotdbPort: 5678,
    iotdbUser: "mock-user",
    iotdbPassword: "mock-password",
    fetchSize: 2000,
    timeZoneId: "UTC",
    pollIntervalLenInSec: 15, // Mocked interval for the test
  },
}));

// Mock the module where transformSessionDataSet is defined
jest.mock("../utils/database-helper", () => ({
  transformSessionDataSet: jest.fn(), // Ensure transformSessionDataSet is a mock function
}));

describe("SubscriptionSimulator", () => {
  let simulator: SubscriptionSimulator;
  let mockWebSocket: WebSocketWithId;
  let mockSubscribeMessageVIN1: SubscribeMessageType;
  let mockSubscribeMessageVIN2: SubscribeMessageType;
  let mockUnsubscribeMessageVIN1: UnsubscribeMessageType;
  let sendMessageToClientMock: jest.Mock;
  let sendAlreadySubscribedErrorMsg: jest.Mock;
  let mockNewSession: jest.Mocked<IoTDBSession>;

  beforeEach(() => {
    const createStatusMessageMock = jest.fn<
      StatusMessage, // Return type
      [number, string, string] // Parameters: code, message, requestId
    >((code, statusMessage, requestId) => ({
      type: "status",
      code: code,
      message: statusMessage,
      requestId: requestId,
      timestamp: { seconds: 1715253322, nanos: 123000000 }, // Mocked timestamp
    }));

    const createErrorMessageMock = jest.fn<
      ErrorMessage, // Return type
      [number, string, string, string] // Parameters: code, message, reason, requestId
    >((code, statusMessage, reason, requestId) => ({
      type: "error",
      code: code,
      message: statusMessage,
      reason: reason,
      requestId: requestId,
    }));

    mockNewSession = {
      open: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      isOpen: jest.fn().mockReturnValue(true),
      getDataPoints: jest.fn(),
      getLatestDataPointsSince: jest.fn().mockResolvedValue({
        success: true,
        dataPoints: [],
        metadata: [],
        rowTimestamps: new Map(),
      }),
      setDataPoints: jest.fn(),
      createDatabaseIfNeeded: jest.fn().mockResolvedValue(undefined),
      subscribeDataPoints: jest.fn(),
      unsubscribeDataPoints: jest.fn(),
    } as unknown as jest.Mocked<IoTDBSession>;

    sendAlreadySubscribedErrorMsg = jest.fn();
    sendMessageToClientMock = jest.fn();
    simulator = new SubscriptionSimulator(
      mockNewSession,
      sendMessageToClientMock,
      jest.fn(),
      createStatusMessageMock,
      createErrorMessageMock,
      sendAlreadySubscribedErrorMsg,
    );

    mockWebSocket = { id: "ws1" } as WebSocketWithId;
    mockSubscribeMessageVIN1 = {
      instance: "VIN_1",
      requestId: "requestId1",
      path: "Vehicle_CurrentLocation",
      root: "relative",
      format: "flat",
      type: "subscribe",
    } as SubscribeMessageType;

    mockSubscribeMessageVIN2 = {
      instance: "VIN_2",
      requestId: "requestId2",
      path: "Vehicle_CurrentLocation",
      root: "relative",
      format: "flat",
      type: "subscribe",
    } as SubscribeMessageType;

    mockUnsubscribeMessageVIN1 = {
      instance: "VIN_1",
      requestId: "requestId3",
    } as UnsubscribeMessageType;

    const subscription = {
      vin: "VIN_1",
      dataPoints: new Set<string>(["datapoint1", "datapoint2"]),
      lastSentTimestamps: new Map<string, number>(),
      requestId: "requestId1",
      path: "Vehicle_CurrentLocation",
      root: "relative" as const,
      format: "flat" as const,
    };
    simulator["websocketToSubscriptionsMap"].set(mockWebSocket, [subscription]);
  });

  afterEach(() => {
    jest.clearAllMocks();
    if (simulator["intervalId"]) {
      clearInterval(simulator["intervalId"]);
      simulator["intervalId"] = null; // Reset intervalId
    }
    jest.clearAllTimers(); // Clear any remaining active timers
    process.removeAllListeners("exit");
    process.removeAllListeners("SIGINT");
  });

  describe("subscribe", () => {
    test("does not send already-subscribed error on first subscribe", () => {
      void simulator.subscribe(mockSubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
      ]);

      expect(sendAlreadySubscribedErrorMsg).not.toHaveBeenCalled();
    });

    test("creates a new subscription if client is not subscribed to provided VIN", () => {
      void simulator.subscribe(mockSubscribeMessageVIN2, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["websocketToSubscriptionsMap"].size).toBe(1);
      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      expect(subscriptions).toBeDefined();
      expect(subscriptions?.length).toBe(2);
      expect(
        subscriptions?.find(
          (subscription) =>
            subscription.vin === mockSubscribeMessageVIN2.instance,
        )?.dataPoints.size,
      ).toBe(2);
    });

    test("replaces existing subscription when requestId matches", () => {
      const replacementMessage = {
        ...mockSubscribeMessageVIN1,
        instance: "VIN_1",
        requestId: "requestId1",
        path: "Vehicle_CurrentLocation_Latitude",
        root: "absolute",
        format: "nested",
      } as SubscribeMessageType;

      // Subscribe with the replacement message
      void simulator.subscribe(replacementMessage, mockWebSocket, [
        "datapointNew",
      ]);

      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      if (!subscriptions) {
        throw new Error("Subscriptions should be defined");
      }
      const replaced = subscriptions.find(
        (sub) => sub.requestId === "requestId1",
      );

      expect(replaced).toBeDefined();
      expect(replaced?.vin).toBe("VIN_1");
      expect(replaced?.path).toBe("Vehicle_CurrentLocation_Latitude");
      expect(replaced?.root).toBe("absolute");
      expect(replaced?.format).toBe("nested");
      expect(replaced?.dataPoints.size).toBe(1);
      expect(replaced?.dataPoints.has("datapointNew")).toBeTruthy();
    });

    test("updates subscription datapoints when requestId matches", () => {
      void simulator.subscribe(mockSubscribeMessageVIN1, mockWebSocket, [
        "datapointNew",
        "datapoint2",
      ]);

      expect(simulator["websocketToSubscriptionsMap"].size).toBe(1);
      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      expect(subscriptions).toBeDefined();
      expect(subscriptions?.length).toBe(1);
      expect(
        subscriptions?.find(
          (subscription) =>
            subscription.vin === mockSubscribeMessageVIN1.instance,
        )?.dataPoints.size,
      ).toBe(2);
    });

    test("starts a periodic database listener if no intervalId is set", () => {
      simulator["intervalId"] = null;

      void simulator.subscribe(mockSubscribeMessageVIN2, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["intervalId"]).not.toBeNull();
    });
  });

  describe("unsubscribe", () => {
    test("remove subscription with exact matching datapoints", () => {
      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      if (!subscriptions) {
        throw new Error("Subscriptions should be defined");
      }
      subscriptions.push({
        vin: "VIN_1",
        dataPoints: new Set<string>(["datapoint3", "datapoint4"]),
        lastSentTimestamps: new Map<string, number>(),
        requestId: "requestId2",
        path: "Vehicle_Speed",
        root: "relative" as const,
        format: "flat" as const,
      });

      // Unsubscribe with datapoints that match the first mocked subscription
      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["websocketToSubscriptionsMap"].size).toBe(1);
      const remainingSubscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      expect(remainingSubscriptions).toBeDefined();
      expect(remainingSubscriptions?.length).toBe(1);
      expect(
        remainingSubscriptions?.find((sub) => sub.requestId === "requestId2"),
      ).toBeDefined();
      expect(
        remainingSubscriptions?.find((sub) => sub.requestId === "requestId1"),
      ).toBeUndefined();
    });

    test("remove multiple subscriptions if they have exact matching datapoints", () => {
      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      if (!subscriptions) {
        throw new Error("Subscriptions should be defined");
      }
      subscriptions.push({
        vin: "VIN_1",
        dataPoints: new Set<string>(["datapoint1", "datapoint2"]),
        lastSentTimestamps: new Map<string, number>(),
        requestId: "requestId3",
        path: "Vehicle_CurrentLocation",
        root: "relative" as const,
        format: "flat" as const,
      });

      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["websocketToSubscriptionsMap"].size).toBe(0);
    });

    test("calls sendMessageToClient if unsubscribe datapoints do not match exactly", () => {
      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapointUnknown",
      ]);

      expect(sendMessageToClientMock).toHaveBeenCalledWith(
        mockWebSocket,
        expect.objectContaining({
          type: "error",
          code: 404,
          requestId: "requestId3",
          message: expect.stringContaining("Subscription not found"),
          reason: expect.stringContaining(
            "Cannot unsubscribe. No subscription for instance 'VIN_1' with the provided data points.",
          ),
        }),
      );
    });

    test("calls sendMessageToClient if unsubscribe with partial datapoints", () => {
      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
      ]);

      expect(sendMessageToClientMock).toHaveBeenCalledWith(
        mockWebSocket,
        expect.objectContaining({
          type: "error",
          code: 404,
          requestId: "requestId3",
          message: expect.stringContaining("Subscription not found"),
          reason: expect.stringContaining(
            "Cannot unsubscribe. No subscription for instance 'VIN_1' with the provided data points.",
          ),
        }),
      );
    });

    test("stops the timer if there is no subscription left", () => {
      void simulator.subscribe(mockSubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);
      expect(simulator["intervalId"]).not.toBeNull();

      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["intervalId"]).toBeNull();
    });

    test("does not stop timer if other subscriptions exist", () => {
      void simulator.subscribe(mockSubscribeMessageVIN2, mockWebSocket, [
        "datapoint3",
      ]);
      const intervalId = simulator["intervalId"];
      expect(intervalId).not.toBeNull();

      simulator.unsubscribe(mockUnsubscribeMessageVIN1, mockWebSocket, [
        "datapoint1",
        "datapoint2",
      ]);

      expect(simulator["intervalId"]).toBe(intervalId);
      const subscriptions =
        simulator["websocketToSubscriptionsMap"].get(mockWebSocket);
      if (!subscriptions) {
        throw new Error("Subscriptions should be defined");
      }
      expect(subscriptions.length).toBe(1);
      expect(subscriptions.find((sub) => sub.vin === "VIN_2")).toBeDefined();
    });

    test("returns error when unsubscribing from non-existent VIN", () => {
      const nonExistentVINMessage = {
        instance: "VIN_NONEXISTENT",
        requestId: "requestId5",
      } as UnsubscribeMessageType;

      simulator.unsubscribe(nonExistentVINMessage, mockWebSocket, [
        "datapoint1",
      ]);

      expect(sendMessageToClientMock).toHaveBeenCalledWith(
        mockWebSocket,
        expect.objectContaining({
          type: "error",
          code: 404,
          requestId: "requestId5",
          message: expect.stringContaining("Subscription not found"),
          reason: expect.stringContaining(
            "Cannot unsubscribe. No subscription for instance 'VIN_NONEXISTENT' with the provided data points.",
          ),
        }),
      );
    });

    test("returns error when unsubscribing from non-existent websocket", () => {
      const nonExistentWebSocket = { id: "ws_unknown" } as WebSocketWithId;

      simulator.unsubscribe(mockUnsubscribeMessageVIN1, nonExistentWebSocket, [
        "datapoint1",
      ]);

      expect(sendMessageToClientMock).toHaveBeenCalledWith(
        nonExistentWebSocket,
        expect.objectContaining({
          type: "error",
          code: 404,
          requestId: "requestId3",
          message: expect.stringContaining("Subscription not found"),
          reason: expect.stringContaining(
            "Cannot unsubscribe. No subscription for instance 'VIN_1'",
          ),
        }),
      );
    });
  });

  describe("notifyDatabaseChanges", () => {
    // Fake IoTDB: rows of one data point; a row is only returned once it is visible.
    type Row = { timestamp: number; value: number; visible: boolean };
    let rows: Row[];
    let lastSent: Map<string, number>;

    beforeEach(() => {
      rows = [];
      lastSent = new Map([["Vehicle_Speed", 1000]]);
      simulator["websocketToSubscriptionsMap"].set(mockWebSocket, [
        {
          vin: "VIN_1",
          dataPoints: new Set<string>(["Vehicle_Speed"]),
          lastSentTimestamps: lastSent,
          requestId: "requestId1",
          path: "Vehicle_Speed",
          root: "relative",
          format: "flat",
        },
      ]);
      mockNewSession.getLatestDataPointsSince.mockImplementation(
        async (afterTimestamps: Map<string, number>) => {
          const after = afterTimestamps.get("Vehicle_Speed") ?? 0;
          const latest = rows
            .filter((row) => row.visible && row.timestamp > after)
            .reduce<
              Row | undefined
            >((best, row) => (best && best.timestamp > row.timestamp ? best : row), undefined);
          return {
            success: true,
            dataPoints: latest
              ? [{ name: "Vehicle.Speed", value: latest.value }]
              : [],
            metadata: [],
            rowTimestamps: latest
              ? new Map([["Vehicle_Speed", latest.timestamp]])
              : new Map(),
          };
        },
      );
      (
        simulator["createDataContentMessage"] as unknown as jest.Mock
      ).mockImplementation(
        (
          instance: string,
          dataPoints: Array<{ name: string; value: unknown }>,
        ) =>
          ({
            type: "data",
            instance,
            data: dataPoints,
          }) as unknown as DataContentMessage,
      );
    });

    const sentValues = (): unknown[] =>
      sendMessageToClientMock.mock.calls.map(
        ([, message]) =>
          (message as { data: Array<{ value: unknown }> }).data[0].value,
      );

    test("sends a row that becomes visible after the poll for its timestamp", async () => {
      // Row written at 1100, but the insert is slow: not visible at the first poll.
      rows.push({ timestamp: 1100, value: 100, visible: false });
      await simulator["notifyDatabaseChanges"]();
      expect(sendMessageToClientMock).not.toHaveBeenCalled();

      rows[0].visible = true;
      rows.push({ timestamp: 1300, value: -120, visible: false });
      await simulator["notifyDatabaseChanges"]();
      expect(sentValues()).toEqual([100]);

      rows[1].visible = true;
      await simulator["notifyDatabaseChanges"]();
      expect(sentValues()).toEqual([100, -120]);
      expect(lastSent.get("Vehicle_Speed")).toBe(1300);
    });

    test("does not send the same row twice", async () => {
      rows.push({ timestamp: 1100, value: 100, visible: true });
      await simulator["notifyDatabaseChanges"]();
      await simulator["notifyDatabaseChanges"]();
      expect(sentValues()).toEqual([100]);
    });

    test("does not send rows from before the subscription", async () => {
      rows.push({ timestamp: 900, value: 1, visible: true });
      await simulator["notifyDatabaseChanges"]();
      expect(sendMessageToClientMock).not.toHaveBeenCalled();
    });

    test("subscribe starts the data points at the subscribe time", async () => {
      const before = Date.now();
      await simulator.subscribe(mockSubscribeMessageVIN2, mockWebSocket, [
        "datapoint1",
      ]);
      const subscribedAt = simulator["websocketToSubscriptionsMap"]
        .get(mockWebSocket)
        ?.find((sub) => sub.vin === "VIN_2")
        ?.lastSentTimestamps.get("datapoint1");
      expect(subscribedAt).toBeGreaterThanOrEqual(before);
      expect(subscribedAt).toBeLessThanOrEqual(Date.now());
    });

    test("skips a tick while the previous poll still runs", async () => {
      let finishQuery: () => void = () => {};
      mockNewSession.getLatestDataPointsSince.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishQuery = () =>
              resolve({
                success: true,
                dataPoints: [],
                metadata: [],
                rowTimestamps: new Map(),
              });
          }),
      );

      const firstPoll = simulator["notifyDatabaseChanges"]();
      await simulator["notifyDatabaseChanges"](); // returns at once
      expect(mockNewSession.getLatestDataPointsSince).toHaveBeenCalledTimes(1);

      finishQuery();
      await firstPoll;
      await simulator["notifyDatabaseChanges"]();
      expect(mockNewSession.getLatestDataPointsSince).toHaveBeenCalledTimes(2);
    });

    test("keeps the last sent timestamp when the query fails", async () => {
      mockNewSession.getLatestDataPointsSince.mockResolvedValueOnce({
        success: false,
        error: "query failed",
      });
      await simulator["notifyDatabaseChanges"]();
      expect(lastSent.get("Vehicle_Speed")).toBe(1000);
      expect(sendMessageToClientMock).not.toHaveBeenCalled();
    });
  });
});
