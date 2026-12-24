package com.mirro.common.realtime.dto;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Body of engine calls that only need to know who acted, for the transaction origin. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class UserRequestDto {

    private UUID userId;
}
