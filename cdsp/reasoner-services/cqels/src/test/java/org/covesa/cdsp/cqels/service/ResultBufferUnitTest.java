package org.covesa.cdsp.cqels.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ResultBufferUnitTest {

    @Test
    void resultsAreReturnedOnlyOnce() {
        ResultBuffer buffer = new ResultBuffer(List.of("x"), 10);
        buffer.onResult(Map.of("x", 1));
        buffer.onResult(Map.of("x", 2));

        assertEquals(List.of(Map.of("x", 1), Map.of("x", 2)), buffer.drain());
        assertTrue(buffer.drain().isEmpty());
    }

    @Test
    void fullBufferDropsTheOldestResults() {
        ResultBuffer buffer = new ResultBuffer(List.of("x"), 2);
        buffer.onResult(Map.of("x", 1));
        buffer.onResult(Map.of("x", 2));
        buffer.onResult(Map.of("x", 3));

        assertEquals(List.of(Map.of("x", 2), Map.of("x", 3)), buffer.drain());
    }

    @Test
    void errorIsKeptAndEarlierResultsCanStillBeFetched() {
        ResultBuffer buffer = new ResultBuffer(List.of("x"), 10);
        buffer.onResult(Map.of("x", 1));
        assertNull(buffer.failure());

        buffer.onError(new IllegalStateException("too many bindings"));

        assertEquals("IllegalStateException: too many bindings", buffer.failure());
        assertEquals(List.of(Map.of("x", 1)), buffer.drain()); // rows from before the error
        assertEquals("IllegalStateException: too many bindings", buffer.failure()); // stays failed
    }
}
