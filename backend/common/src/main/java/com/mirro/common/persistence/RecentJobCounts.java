package com.mirro.common.persistence;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/** How many AI jobs one user queued in the last minute and the last day. */
@Data
@AllArgsConstructor
@NoArgsConstructor
public class RecentJobCounts {

    private Long lastMinute;
    private Long lastDay;
}
