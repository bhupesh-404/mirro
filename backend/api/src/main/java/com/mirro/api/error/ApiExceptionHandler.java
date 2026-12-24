package com.mirro.api.error;

import com.mirro.common.error.ErrorCode;
import com.mirro.common.error.MirroException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.bind.support.WebExchangeBindException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.server.ServerWebInputException;

/** Turns every failure into the contract's error body, so clients never see a stack trace. */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(MirroException.class)
    ResponseEntity<ErrorResDto> handleDomainError(MirroException error) {
        return respond(error.errorCode(), error.getMessage());
    }

    @ExceptionHandler(WebExchangeBindException.class)
    ResponseEntity<ErrorResDto> handleInvalidBody(WebExchangeBindException error) {
        String message = error.getFieldErrors().stream()
                .findFirst()
                .map(ApiExceptionHandler::describe)
                .orElse("Invalid request body");
        return respond(ErrorCode.BAD_REQUEST, message);
    }

    /** Unreadable JSON, a wrong field type, a malformed id in the path. */
    @ExceptionHandler(ServerWebInputException.class)
    ResponseEntity<ErrorResDto> handleUnreadableInput(ServerWebInputException error) {
        return respond(ErrorCode.BAD_REQUEST, "Invalid request: " + error.getReason());
    }

    /** Framework errors such as an unknown route (404) or a wrong method (405). */
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ErrorResDto> handleStatus(ResponseStatusException error) {
        int status = error.getStatusCode().value();
        return ResponseEntity.status(status)
                .body(new ErrorResDto(ErrorCode.fromStatus(status).code(), error.getReason()));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ErrorResDto> handleUnexpected(Exception error) {
        LOG.error("Unexpected error", error);
        return respond(ErrorCode.INTERNAL_ERROR, "Something went wrong");
    }

    private static ResponseEntity<ErrorResDto> respond(ErrorCode code, String message) {
        return ResponseEntity.status(code.status()).body(new ErrorResDto(code.code(), message));
    }

    private static String describe(FieldError fieldError) {
        return fieldError.getField() + ": " + fieldError.getDefaultMessage();
    }
}
