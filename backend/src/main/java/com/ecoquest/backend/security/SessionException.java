package com.ecoquest.backend.security;

/** The refresh cookie does not stand for a live session. Answered with 401. */
public class SessionException extends RuntimeException {
    public SessionException(String message) {
        super(message);
    }
}
