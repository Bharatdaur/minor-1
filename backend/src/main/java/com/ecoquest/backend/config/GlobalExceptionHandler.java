package com.ecoquest.backend.config;

import com.ecoquest.backend.security.AuthHelper;
import com.ecoquest.backend.security.SessionException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.util.Map;

/**
 * GlobalExceptionHandler – Translates framework exceptions into consistent
 * { "error": "..." } JSON responses matching the API specification.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleMalformedJson(HttpMessageNotReadableException ex) {
        return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid or malformed JSON request body.");
    }

    @ExceptionHandler(SessionException.class)
    public ResponseEntity<Map<String, Object>> handleSession(SessionException ex) {
        return AuthHelper.errorResponse(HttpStatus.UNAUTHORIZED, ex.getMessage());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleWrongType(MethodArgumentTypeMismatchException ex) {
        return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid value for '" + ex.getName() + "'.");
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, Object>> handleUnknownPath(NoResourceFoundException ex) {
        return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Endpoint not found.");
    }

    /** Two requests created the same thing at once; the database kept the first. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, Object>> handleConflict(DataIntegrityViolationException ex) {
        return AuthHelper.errorResponse(HttpStatus.CONFLICT, "This conflicts with data that already exists.");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<Map<String, Object>> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        return AuthHelper.errorResponse(HttpStatus.METHOD_NOT_ALLOWED, ex.getMessage());
    }
}
