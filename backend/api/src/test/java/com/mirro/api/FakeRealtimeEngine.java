package com.mirro.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.concurrent.TimeUnit;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.QueueDispatcher;
import okhttp3.mockwebserver.RecordedRequest;

/**
 * Stands in for the realtime engine's internal HTTP API. One instance serves the whole test JVM, because the
 * Spring context (and its RealtimeClient) is shared between test classes; {@link #reset()} isolates tests.
 */
public final class FakeRealtimeEngine {

    private final MockWebServer server = new MockWebServer();

    FakeRealtimeEngine() {
        try {
            server.start();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public String url() {
        return server.url("/").toString();
    }

    /** Forgets queued responses and recorded requests. An unexpected call gets a 500. */
    public void reset() {
        QueueDispatcher dispatcher = new QueueDispatcher();
        dispatcher.setFailFast(new MockResponse().setResponseCode(500));
        server.setDispatcher(dispatcher);
        try {
            while (server.takeRequest(0, TimeUnit.MILLISECONDS) != null) {
                // drain requests recorded by earlier tests
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    public void respond(int status, String json) {
        server.enqueue(new MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(json));
    }

    public void respondNoContent() {
        server.enqueue(new MockResponse().setResponseCode(204));
    }

    public RecordedRequest takeRequest() {
        try {
            RecordedRequest request = server.takeRequest(5, TimeUnit.SECONDS);
            assertThat(request).as("a call to the realtime engine").isNotNull();
            return request;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    public void assertNotCalled() {
        try {
            assertThat(server.takeRequest(200, TimeUnit.MILLISECONDS)).as("a call to the realtime engine").isNull();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
