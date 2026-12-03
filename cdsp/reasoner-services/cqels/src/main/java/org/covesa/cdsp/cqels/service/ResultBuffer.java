package org.covesa.cdsp.cqels.service;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import org.cqels.engine.QueryResultListener;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Results of one continuous query that the Knowledge Layer has not fetched yet.
 * When the buffer is full, the oldest result is dropped. It is the query's
 * listener, so it also keeps the error after which the engine gives no more
 * results for the query.
 */
class ResultBuffer implements QueryResultListener<Map<String, Object>> {

    private static final Logger logger = LoggerFactory.getLogger(ResultBuffer.class);
    private final int maxSize;
    private final Deque<Map<String, Object>> results = new ArrayDeque<>();
    private boolean dropping = false;

    /** Why the query gives no more results, or null while it works. */
    private volatile String failure;

    /**
     * The query the results belong to, for the log; set once the engine returns the
     * id.
     */
    volatile String queryId;

    /** The query's SELECT variables, for the header of the results. */
    final List<String> variables;

    /**
     * @param variables the query's SELECT variables
     * @param maxSize   the maximum number of results kept
     */
    ResultBuffer(List<String> variables, int maxSize) {
        this.variables = variables;
        this.maxSize = maxSize;
    }

    /**
     * Adds a result; drops the oldest one if the buffer is full.
     *
     * @param result one result row, variable name to value
     */
    @Override
    public synchronized void onResult(Map<String, Object> result) {
        if (results.size() >= maxSize) {
            results.removeFirst();
            if (!dropping) {
                logger.warn("Results buffer of query {} is full ({}), dropping the oldest results", queryId, maxSize);
                dropping = true;
            }
        }
        results.addLast(result);
    }

    /**
     * Takes all buffered results, so each result is returned only once.
     *
     * @return the results since the last call, oldest first
     */
    synchronized List<Map<String, Object>> drain() {
        List<Map<String, Object>> drained = new ArrayList<>(results);
        results.clear();
        dropping = false;
        return drained;
    }

    /**
     * Keeps the error of the query. After an error, the engine gives no more results
     * for the query, also for later data, and does not tell it otherwise (CQELS4J
     * issue 138).
     *
     * @param error the error the engine reports, for example
     *              WindowedJoinCapExceeded
     */
    @Override
    public void onError(Throwable error) {
        failure = error.getClass().getSimpleName() + ": " + error.getMessage();
        logger.error("Query {} gives no more results after an engine error: {}", queryId, failure);
    }

    /**
     * @return why the query gives no more results, or null while it works
     */
    String failure() {
        return failure;
    }
}
