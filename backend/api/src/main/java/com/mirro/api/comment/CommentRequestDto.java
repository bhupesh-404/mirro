package com.mirro.api.comment;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class CommentRequestDto {

    @Size(max = 64)
    private String objectId;
    private UUID parentId;
    @NotBlank
    @Size(max = 5000)
    private String body;
    private List<UUID> mentions;
}
