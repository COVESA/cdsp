package org.covesa.cdsp.cqels.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.covesa.cdsp.cqels.service.Session;
import org.covesa.cdsp.cqels.service.SessionRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

class StreamControllerUnitTest {

    /**
     * Rows from before an engine error are returned with 200 first; only the next
     * call, with no rows left, answers 410.
     */
    @Test
    void rowsFromBeforeAnErrorComeFirst() {
        Session session = mock(Session.class);
        SessionRegistry sessions = mock(SessionRegistry.class);
        when(sessions.get("ds")).thenReturn(Optional.of(session));
        when(session.drainResults("Q"))
                .thenReturn(Optional.of(new Session.Results(List.of("x"), List.of(Map.of("x", 7)), "err")))
                .thenReturn(Optional.of(new Session.Results(List.of("x"), List.of(), "err")));
        StreamController controller = new StreamController(sessions);

        ResponseEntity<String> first = controller.results("ds", "Q");
        assertEquals(200, first.getStatusCode().value());
        assertTrue(first.getBody().contains("\"7\""), first.getBody());

        assertEquals(410, controller.results("ds", "Q").getStatusCode().value());
    }
}
