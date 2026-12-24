package com.mirro.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class RoleTest {

    @Test
    void ranksOwnerAboveEditorAboveCommenterAboveViewer() {
        assertThat(Role.OWNER.atLeast(Role.EDITOR)).isTrue();
        assertThat(Role.EDITOR.atLeast(Role.COMMENTER)).isTrue();
        assertThat(Role.COMMENTER.atLeast(Role.VIEWER)).isTrue();
        assertThat(Role.EDITOR.atLeast(Role.EDITOR)).isTrue();
        assertThat(Role.COMMENTER.atLeast(Role.EDITOR)).isFalse();
        assertThat(Role.VIEWER.atLeast(Role.COMMENTER)).isFalse();
    }

    @Test
    void readsAndWritesTheLowerCaseNamesOfTheContract() {
        assertThat(Role.fromValue("commenter")).isEqualTo(Role.COMMENTER);
        assertThat(Role.EDITOR.value()).isEqualTo("editor");
    }

    @Test
    void rejectsAnUnknownRole() {
        assertThatThrownBy(() -> Role.fromValue("admin")).isInstanceOf(IllegalArgumentException.class);
    }
}
