package com.mirro.common.error;

/** A domain failure that maps one-to-one onto the contract's error body. */
public class MirroException extends RuntimeException {

    private final ErrorCode errorCode;

    public MirroException(ErrorCode errorCode, String message) {
        super(message);
        this.errorCode = errorCode;
    }

    public ErrorCode errorCode() {
        return errorCode;
    }

    public static MirroException badRequest(String message) {
        return new MirroException(ErrorCode.BAD_REQUEST, message);
    }

    public static MirroException unauthorized(String message) {
        return new MirroException(ErrorCode.UNAUTHORIZED, message);
    }

    public static MirroException forbidden(String message) {
        return new MirroException(ErrorCode.FORBIDDEN, message);
    }

    public static MirroException notFound(String message) {
        return new MirroException(ErrorCode.NOT_FOUND, message);
    }

    public static MirroException conflict(String message) {
        return new MirroException(ErrorCode.CONFLICT, message);
    }

    public static MirroException rateLimited(String message) {
        return new MirroException(ErrorCode.RATE_LIMITED, message);
    }

    public static MirroException badGateway(String message) {
        return new MirroException(ErrorCode.BAD_GATEWAY, message);
    }
}
