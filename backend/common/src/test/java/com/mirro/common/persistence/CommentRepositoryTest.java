package com.mirro.common.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.r2dbc.test.autoconfigure.DataR2dbcTest;
import org.springframework.r2dbc.core.DatabaseClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import reactor.test.StepVerifier;

@DataR2dbcTest
class CommentRepositoryTest {

    @Autowired
    private CommentRepository commentRepository;
    @Autowired
    private DatabaseClient db;

    private TestRows.SeededBoard board;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        TestPersistenceApplication.databaseProperties(registry);
    }

    @BeforeEach
    void seed() {
        board = TestRows.newBoard(db);
    }

    @Test
    void storesMentionsAsAUuidArray() {
        UUID mentioned = board.userId();
        Comment saved = save(comment(board.userId(), List.of(mentioned)));

        StepVerifier.create(commentRepository.findByIdAndBoardId(saved.getId(), board.boardId()))
                .assertNext(found -> assertThat(found.getMentions()).containsExactly(mentioned))
                .verifyComplete();
    }

    /** Undoing a critique must remove the AI's comments and nothing a person wrote, even if its id is passed. */
    @Test
    void deletesOnlyTheGivenAuthorsComments() {
        Comment byAi = save(comment(SystemUsers.MIRRO_AI, List.of()));
        Comment byPerson = save(comment(board.userId(), List.of()));

        StepVerifier.create(commentRepository.deleteByAuthor(
                        board.boardId(), SystemUsers.MIRRO_AI, new UUID[] {byAi.getId(), byPerson.getId()}).map(Comment::getId))
                .expectNext(byAi.getId())
                .verifyComplete();
        StepVerifier.create(commentRepository.existsById(byPerson.getId()))
                .expectNext(true)
                .verifyComplete();
    }

    private Comment save(Comment comment) {
        return commentRepository.save(comment).blockOptional().orElseThrow();
    }

    private Comment comment(UUID authorId, List<UUID> mentions) {
        return new Comment(null, board.boardId(), "object-1", null, authorId, "Looks good", mentions, false, Instant.now());
    }
}
