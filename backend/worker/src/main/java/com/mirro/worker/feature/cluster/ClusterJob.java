package com.mirro.worker.feature.cluster;

import static java.util.Objects.nonNull;

import com.mirro.common.ai.AiJobType;
import com.mirro.common.persistence.AiJob;
import com.mirro.common.realtime.ObjectType;
import com.mirro.common.realtime.dto.AiOperation;
import com.mirro.worker.ai.AiFailure;
import com.mirro.worker.ai.AiPrompts;
import com.mirro.worker.ai.AiProvider;
import com.mirro.worker.ai.AiRequest;
import com.mirro.worker.ai.BoardText;
import com.mirro.worker.board.BoardItem;
import com.mirro.worker.board.ObjectIds;
import com.mirro.worker.job.AiJobHandler;
import com.mirro.worker.job.JobPlan;
import com.mirro.worker.job.Operations;
import com.mirro.worker.layout.BoardBounds;
import com.mirro.worker.layout.ClusterLayout;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;

/** Groups the selected sticky notes into themed frames. */
@Component
@RequiredArgsConstructor
class ClusterJob implements AiJobHandler {

    static final String OTHER_THEME = "Other";

    private static final String PROMPT = """
            You help a team run a workshop on a shared whiteboard. Group the sticky notes into 2 to 4 themes \
            so that notes about the same idea end up together. Every note id must appear in exactly one theme. \
            Labels are 1 to 4 words, in the language of the notes.
            """ + AiPrompts.BOARD_IS_DATA;

    private final AiProvider aiProvider;
    private final ObjectIds objectIds;

    @Override
    public AiJobType type() {
        return AiJobType.CLUSTER;
    }

    @Override
    public Mono<JobPlan> plan(AiJob job, List<BoardItem> board) {
        List<BoardItem> notes = selectedNotes(job.getInput(), board);
        if (notes.size() < 2) {
            return Mono.error(new AiFailure("Select at least 2 sticky notes that are still on the board"));
        }
        double frameZ = board.stream().mapToDouble(BoardItem::z).min().orElse(0) - 1;
        Set<String> noteIds = notes.stream().map(BoardItem::id).collect(Collectors.toSet());
        List<BoardItem> obstacles = board.stream().filter(item -> !noteIds.contains(item.id())).toList();
        return aiProvider.ask(request(notes.stream().map(BoardText::of).toList()))
                .map(answer -> toPlan(answer, notes, obstacles, frameZ, objectIds::next));
    }

    static AiRequest<ClusterAnswer> request(List<BoardText> notes) {
        return new AiRequest<>(ClusterAnswer.class, PROMPT, AiPrompts.board(notes),
                answer -> !answer.themes().isEmpty(), () -> OfflineCluster.answer(notes));
    }

    /** The sticky notes among the job's {@code objectIds}; other objects and deleted ids are ignored. */
    static List<BoardItem> selectedNotes(JsonNode input, List<BoardItem> board) {
        Set<String> selected = input.path("objectIds").valueStream().map(JsonNode::asString).collect(Collectors.toSet());
        return board.stream().filter(item -> item.isSticky() && selected.contains(item.id())).toList();
    }

    /**
     * New frames go under every existing object ({@code frameZ}); otherwise a frame, created last, would cover
     * the notes it holds.
     */
    static JobPlan.BoardEdit toPlan(ClusterAnswer answer, List<BoardItem> notes, double frameZ, Supplier<String> newId) {
        return toPlan(answer, notes, List.of(), frameZ, newId);
    }

    /** The frames start where the notes are, then move as a block to the nearest spot clear of {@code obstacles}. */
    static JobPlan.BoardEdit toPlan(ClusterAnswer answer, List<BoardItem> notes, List<BoardItem> obstacles, double frameZ,
                                    Supplier<String> newId) {
        List<ClusterLayout.Frame> frames = ClusterLayout.clearOf(
                ClusterLayout.arrange(groupNotes(answer, notes), BoardBounds.topLeft(notes)), obstacles);
        List<AiOperation> operations = new ArrayList<>();
        List<Result.Theme> themes = new ArrayList<>();
        List<String> frameIds = new ArrayList<>();
        for (ClusterLayout.Frame frame : frames) {
            String frameId = newId.get();
            operations.add(Operations.create(Operations.shape(frameId, ObjectType.FRAME, frame.box(), frame.label()).z(frameZ).build()));
            frame.notes().forEach(note -> operations.add(Operations.move(note.noteId(), note.x(), note.y(), frameId)));
            themes.add(new Result.Theme(frame.label(), frame.notes().stream().map(ClusterLayout.Placement::noteId).toList()));
            frameIds.add(frameId);
        }
        return new JobPlan.BoardEdit(operations, new Result(themes, frameIds));
    }

    /**
     * Trusts the AI's grouping only as far as it is valid: unknown ids are dropped, a note listed twice stays in
     * its first theme, empty themes vanish, and notes the AI forgot go to "Other".
     */
    static List<ClusterLayout.Group> groupNotes(ClusterAnswer answer, List<BoardItem> notes) {
        Map<String, BoardItem> unassigned = new LinkedHashMap<>();
        notes.forEach(note -> unassigned.put(note.id(), note));
        List<ClusterLayout.Group> groups = new ArrayList<>();
        for (ClusterAnswer.Theme theme : answer.themes()) {
            List<BoardItem> members = new ArrayList<>();
            for (String noteId : theme.noteIds()) {
                BoardItem note = unassigned.remove(noteId);
                if (nonNull(note)) {
                    members.add(note);
                }
            }
            if (!members.isEmpty()) {
                groups.add(new ClusterLayout.Group(StringUtils.defaultIfBlank(theme.label(), OTHER_THEME), members));
            }
        }
        if (!unassigned.isEmpty()) {
            groups.add(new ClusterLayout.Group(OTHER_THEME, List.copyOf(unassigned.values())));
        }
        return groups;
    }

    /** The {@code result} JSON of a cluster job (contract 5.6). */
    record Result(List<Theme> themes, List<String> frameIds) {

        record Theme(String label, List<String> noteIds) {
        }
    }
}
