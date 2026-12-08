/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import { useEffect, useMemo, useState } from "react";
import type {
  AutomatonKind,
  AutomatonPayload,
  AutomatonState,
} from "../types/types";
import {
  classifyAutomaton,
  destinationsFromText,
  isAutomatonPayload,
  isEpsilonSymbol,
} from "../functions/functions";
import "./VisualizePage.css";
import { RegexEquivalencePanel } from "../components/RegexEquivalencePanel";

/**
 *  Kinds of events used to reveal the graph one operation at a time
 */
type ConstructionStepType = "start" | "transition" | "empty" | "unreachable";

/**
 *  Snapshot of graph visibility and table position for one playback step
 */
type ConstructionStep = {
  type: ConstructionStepType;
  currentStateId: string;
  symbolIndex: number | null;
  targetStateId: string | null;
  newlyAddedStateId: string | null;
  transitionKey: string | null;
  visibleStateIds: string[];
  revealedTransitionKeys: string[];
  title: string;
  detail: string;
};

/**
 *  One labeled transition retained inside a source/target graph edge
 */
type EdgeTransition = {
  key: string;
  symbol: string;
  symbolIndex: number;
};

/**
 *  Graph edge joining two states; it can display several input labels
 */
type GraphEdge = {
  sourceId: string;
  targetId: string;
  transitions: EdgeTransition[];
};

type Point = { x: number; y: number };

/**
 *  Builds a stable identifier for a particular source/input/destination transition
 *  @param sourceId Internal ID of the transition's source state
 *  @param symbolIndex a position of the input symbol in the alphabet
 *  @param targetId Internal ID of the destination state
 *  @returns a key unique to this source/input/destination combination
 */
function transitionKey(
  sourceId: string,
  symbolIndex: number,
  targetId: string,
): string {
  return `${sourceId}::${symbolIndex}::${targetId}`;
}

/**
 *  Reads, parses, and validates the JSON payload submitted by the transition-table editor
 *  @returns the parsed automaton or an error message for the unavailable state
 */
function decodePayload(): {
  payload: AutomatonPayload | null;
  error: string | null;
} {
  const raw = new URLSearchParams(window.location.search).get("data");

  if (!raw)
    return {
      payload: null,
      error:
        "No automaton JSON was found in this URL. Return to the editor and submit a transition table.",
    };

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isAutomatonPayload(parsed)) {
      return {
        payload: null,
        error:
          "The submitted JSON does not match the expected automaton data format.",
      };
    }

    return { payload: parsed, error: null };
  } catch {
    return {
      payload: null,
      error:
        "The automaton JSON could not be parsed. Return to the editor and submit the table again.",
    };
  }
}

/**
 *  Builds the BFS playback trace from the start state, checking input columns in table order
 *  Unreachable states are introduced after the start-reachable component is processed
 *  @param payload a validated automaton received from the editor
 *  @returns ordered start, transition, empty-cell, and unreachable-state events
 */
function buildConstructionSteps(payload: AutomatonPayload): ConstructionStep[] {
  if (payload.states.length === 0) return [];

  const stateByName = new Map(
    payload.states.map((state) => [state.name, state] as const),
  );
  const stateById = new Map(
    payload.states.map((state) => [state.id, state] as const),
  );

  const start =
    stateById.get(payload.startStateId) ??
    payload.states.find((state) => state.isStart) ??
    payload.states[0];

  // sets that separate discovered states, processed states, and items currently shown in the graph
  const visibleStateIds = new Set<string>([start.id]);
  const discoveredStateIds = new Set<string>([start.id]);
  const processedStateIds = new Set<string>();
  const revealedTransitionKeys = new Set<string>();

  // FIFO order makes the reachable-state construction breadth-first
  const queue: string[] = [start.id];
  const steps: ConstructionStep[] = [];

  // copy the sets so each event keeps the exact graph snapshot for its playback position
  const addStep = (
    step: Omit<ConstructionStep, "visibleStateIds" | "revealedTransitionKeys">,
  ) => {
    steps.push({
      ...step,
      visibleStateIds: [...visibleStateIds],
      revealedTransitionKeys: [...revealedTransitionKeys],
    });
  };

  addStep({
    type: "start",
    currentStateId: start.id,
    symbolIndex: null,
    targetStateId: null,
    newlyAddedStateId: start.id,
    transitionKey: null,
    title: `Create start state ${start.name}`,
    detail: `${start.name} is the initial state. Its row is highlighted in the transition table, and its node appears in the graph.`,
  });

  while (true) {
    while (queue.length > 0) {
      /*
       *  process the oldest discovered state, then inspect its input columns in table order
       */

      const sourceId = queue.shift();

      if (!sourceId || processedStateIds.has(sourceId)) continue;
      processedStateIds.add(sourceId);

      const source = stateById.get(sourceId);

      if (!source) continue;

      payload.inputSymbols.forEach((symbol, symbolIndex) => {
        const destinations = destinationsFromText(
          source.transitions[symbolIndex] ?? "",
        );
        const displaySymbol = isEpsilonSymbol(symbol) ? "ε" : symbol;

        // empty cells still create a trace event for the table, but they do not create an arrow.
        if (destinations.length === 0) {
          addStep({
            type: "empty",
            currentStateId: source.id,
            symbolIndex,
            targetStateId: null,
            newlyAddedStateId: null,
            transitionKey: null,
            title: `Check ${source.name} on ${displaySymbol}: no transition`,
            detail: `The highlighted cell is empty, so no arrow is added for this input from ${source.name}.`,
          });

          return;
        }

        destinations.forEach((destinationName) => {
          const target = stateByName.get(destinationName);

          if (!target) return;

          let newlyAddedStateId: string | null = null;

          // Queue each destination only once, but still record every transition to it
          if (!discoveredStateIds.has(target.id)) {
            discoveredStateIds.add(target.id);
            visibleStateIds.add(target.id);
            queue.push(target.id);
            newlyAddedStateId = target.id;
          }

          const key = transitionKey(source.id, symbolIndex, target.id);
          revealedTransitionKeys.add(key);

          addStep({
            type: "transition",
            currentStateId: source.id,
            symbolIndex,
            targetStateId: target.id,
            newlyAddedStateId,
            transitionKey: key,
            title: `Add ${source.name} —${displaySymbol}→ ${target.name}`,
            detail: newlyAddedStateId
              ? `A new state ${target.name} is discovered. Reveal its node and draw the transition from ${source.name}.`
              : `Reveal the transition from ${source.name} to the already discovered state ${target.name}.`,
          });
        });
      });
    }

    // Once the start-reachable component is built,
    // introduce any remaining states one at a time so the submitted table is fully represented
    const unreachable = payload.states.find(
      (state) => !processedStateIds.has(state.id),
    );

    if (!unreachable) break;

    visibleStateIds.add(unreachable.id);
    discoveredStateIds.add(unreachable.id);
    queue.push(unreachable.id);

    addStep({
      type: "unreachable",
      currentStateId: unreachable.id,
      symbolIndex: null,
      targetStateId: null,
      newlyAddedStateId: unreachable.id,
      transitionKey: null,
      title: `Introduce unreachable state ${unreachable.name}`,
      detail: `${unreachable.name} cannot be reached from the start state using the transitions processed so far, so it is added as a disconnected state and its row is inspected next.`,
    });
  }

  return steps;
}

/**
 *  Groups transitions by source and destination so labels between the same nodes share one SVG path
 *  @param payload a validated automaton data
 *  @returns graph edges containing the transition labels that belong to each edge
 */
function buildEdges(payload: AutomatonPayload): GraphEdge[] {
  const stateByName = new Map(
    payload.states.map((state) => [state.name, state] as const),
  );
  const edgeMap = new Map<string, GraphEdge>();

  payload.states.forEach((state) => {
    payload.inputSymbols.forEach((symbol, symbolIndex) => {
      destinationsFromText(state.transitions[symbolIndex] ?? "").forEach(
        (destinationName) => {
          const target = stateByName.get(destinationName);

          if (!target) return;

          // group them on one graph edge even if several symbols may connect the same pair of states
          const edgeId = `${state.id}=>${target.id}`;
          const key = transitionKey(state.id, symbolIndex, target.id);
          const transition = {
            key,
            symbol: isEpsilonSymbol(symbol) ? "ε" : symbol,
            symbolIndex,
          };
          const existing = edgeMap.get(edgeId);

          if (existing) existing.transitions.push(transition);
          else
            edgeMap.set(edgeId, {
              sourceId: state.id,
              targetId: target.id,
              transitions: [transition],
            });
        },
      );
    });
  });

  return [...edgeMap.values()];
}

/**
 *  Returns a short description of the rule used to classify the submitted table.
 *  @param kind a detected automaton kind
 *  @returns a readable explanation of the classification
 */
function describeKind(kind: AutomatonKind): string {
  if (kind === "DFA")
    return "Every state/input pair has exactly one destination, and there is no ε input.";

  if (kind === "NFA")
    return "At least one state/input pair has no destination or multiple possible destinations; no ε input column is present.";

  return "The alphabet includes an ε (epsilon), eps, or λ column, allowing transitions without consuming an input symbol.";
}

/**
 *  Displays a state name with its start and accepting markers in the table
 *  @param state a state whose markers should be shown
 *  @returns a compact state label
 */
function StatePill({ state }: { state: AutomatonState }) {
  return (
    <span
      className={`state-pill${state.isStart ? " is-start" : ""}${state.isAccepting ? " is-accepting" : ""}`}
    >
      {state.isStart && <span aria-label="Start state">→ </span>}
      {state.isAccepting && <span aria-label="Accepting state">* </span>}
      {state.name}
    </span>
  );
}

/**
 *  Draws only the states and transitions revealed by the current construction event
 *  @param payload complete automaton data used for labels and state properties
 *  @param edges grouped source/target transitions to draw
 *  @param step current event containing visible-state and visible-transition snapshots.
 *  @returns the SVG automaton graph
 */
function AutomatonGraph({
  payload,
  edges,
  step,
}: {
  payload: AutomatonPayload;
  edges: GraphEdge[];
  step: ConstructionStep;
}) {
  const count = payload.states.length;
  const radius = Math.max(125, count * 31);
  const width = Math.max(840, radius * 2 + 210);
  const height = Math.max(590, radius * 2 + 210);
  const center = { x: width / 2, y: height / 2 };
  const nodeRadius = 29;

  // playback snapshots control which graph nodes and arrows have been revealed so far
  const visibleIds = useMemo(
    () => new Set(step.visibleStateIds),
    [step.visibleStateIds],
  );
  const revealedKeys = useMemo(
    () => new Set(step.revealedTransitionKeys),
    [step.revealedTransitionKeys],
  );

  // place state around a circle; positions remain stable trhoughout playback
  const positions = useMemo(() => {
    const output = new Map<string, Point>();

    payload.states.forEach((state, index) => {
      if (count === 1) output.set(state.id, center);
      else {
        const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
        output.set(state.id, {
          x: center.x + radius * Math.cos(angle),
          y: center.y + radius * Math.sin(angle),
        });
      }
    });

    return output;
  }, [payload.states, count, center.x, center.y, radius]);

  /**
   *  Calculates an SVG path and label position for a normal edge or self-loop
   *  @param edge source and destination states for the graph edge
   *  @returns SVG path data and the coordinates for its label
   */
  function geometry(edge: GraphEdge) {
    const source = positions.get(edge.sourceId) ?? center;
    const target = positions.get(edge.targetId) ?? center;

    // a cubic curve above its state for a self-loop
    // other edges use a curved path between states
    if (edge.sourceId === edge.targetId) {
      const start = { x: source.x - 19, y: source.y - 21 };
      const end = { x: source.x + 19, y: source.y - 21 };
      return {
        path: `M ${start.x} ${start.y} C ${source.x - 72} ${source.y - 93}, ${source.x + 72} ${source.y - 93}, ${end.x} ${end.y}`,
        label: { x: source.x, y: source.y - 72 },
      };
    }

    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    const ux = dx / distance;
    const uy = dy / distance;
    const start = {
      x: source.x + ux * nodeRadius,
      y: source.y + uy * nodeRadius,
    };
    const end = {
      x: target.x - ux * (nodeRadius + 5),
      y: target.y - uy * (nodeRadius + 5),
    };
    const normal = { x: -uy, y: ux };
    const curve = Math.min(46, distance * 0.14);
    const control = {
      x: (start.x + end.x) / 2 + normal.x * curve,
      y: (start.y + end.y) / 2 + normal.y * curve,
    };
    const label = {
      x: 0.25 * start.x + 0.5 * control.x + 0.25 * end.x,
      y: 0.25 * start.y + 0.5 * control.y + 0.25 * end.y,
    };

    return {
      path: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`,
      label,
    };
  }

  return (
    <div
      className="graph-scroll"
      role="region"
      aria-label="Automaton construction diagram"
      tabIndex={0}
    >
      <svg
        className="automaton-graph"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Automaton being constructed from the transition table"
      >
        <defs>
          <marker
            id="edge-arrow"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="3.5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#7b8798" />
          </marker>
          <marker
            id="active-edge-arrow"
            markerWidth="9"
            markerHeight="9"
            refX="7"
            refY="3.5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#df9417" />
          </marker>
          <marker
            id="start-arrow"
            markerWidth="9"
            markerHeight="9"
            refX="7"
            refY="3.5"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L7,3.5 L0,7 Z" fill="#3566c9" />
          </marker>
        </defs>

        {edges.map((edge) => {
          const visibleTransitions = edge.transitions.filter((transition) =>
            revealedKeys.has(transition.key),
          );

          if (
            visibleTransitions.length === 0 ||
            !visibleIds.has(edge.sourceId) ||
            !visibleIds.has(edge.targetId)
          )
            return null;

          const { path, label } = geometry(edge);
          const isActive = visibleTransitions.some(
            (transition) => transition.key === step.transitionKey,
          );
          const labels = [
            ...new Set(
              visibleTransitions.map((transition) => transition.symbol),
            ),
          ];
          const labelText = labels.join(", ");
          const labelWidth = Math.max(36, labelText.length * 8.2 + 14);

          return (
            <g
              key={`${edge.sourceId}-${edge.targetId}`}
              className={`graph-edge${isActive ? " is-active is-entering" : ""}`}
            >
              <path
                d={path}
                pathLength="1"
                markerEnd={
                  isActive ? "url(#active-edge-arrow)" : "url(#edge-arrow)"
                }
              />
              <rect
                x={label.x - labelWidth / 2}
                y={label.y - 12}
                width={labelWidth}
                height={23}
                rx="7"
                className="edge-label-bg"
              />
              <text
                x={label.x}
                y={label.y + 4}
                textAnchor="middle"
                className="edge-label"
              >
                {labelText}
              </text>
            </g>
          );
        })}

        {payload.states.map((state) => {
          if (!visibleIds.has(state.id)) return null;

          const point = positions.get(state.id) ?? center;
          const isCurrent = step.currentStateId === state.id;
          const isTarget = step.targetStateId === state.id;
          const isEntering = step.newlyAddedStateId === state.id;

          return (
            <g
              key={state.id}
              className={`graph-state${isCurrent ? " is-current" : ""}${isTarget ? " is-target" : ""}${isEntering ? " is-entering" : ""}`}
            >
              {state.isStart && (
                <path
                  className="graph-start-arrow"
                  d={`M ${point.x - 76} ${point.y} L ${point.x - nodeRadius - 7} ${point.y}`}
                  markerEnd="url(#start-arrow)"
                />
              )}
              <circle
                cx={point.x}
                cy={point.y}
                r={nodeRadius}
                className="state-circle"
              />
              {state.isAccepting && (
                <circle
                  cx={point.x}
                  cy={point.y}
                  r={nodeRadius - 5}
                  className="state-inner-circle"
                />
              )}
              <text
                x={point.x}
                y={point.y + 5}
                textAnchor="middle"
                className="state-label"
              >
                {state.name}
              </text>
              {state.isStart && (
                <text
                  x={point.x}
                  y={point.y + 51}
                  textAnchor="middle"
                  className="state-meta"
                >
                  start
                </text>
              )}
              {state.isAccepting && (
                <text
                  x={point.x}
                  y={point.y + (state.isStart ? 66 : 48)}
                  textAnchor="middle"
                  className="state-meta accepting-meta"
                >
                  accepting
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 *  Coordinates payload decoding, BFS trace playback, graph rendering, and regex verification
 *  @returns the automaton visualization and equivalence-checking page
 */
export function VisualizePage() {
  const [decoded] = useState(decodePayload);
  const payload = decoded.payload;
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1200);

  const kind = useMemo(
    () => (payload ? classifyAutomaton(payload) : null),
    [payload],
  );

  /*
   *  build the event trace and graph edges once per payload instead of rebuilding on each step
   */
  const constructionSteps = useMemo(
    () => (payload ? buildConstructionSteps(payload) : []),
    [payload],
  );
  const graphEdges = useMemo(
    () => (payload ? buildEdges(payload) : []),
    [payload],
  );
  const step = constructionSteps[stepIndex] ?? constructionSteps[0] ?? null;

  const stateById = useMemo(
    () =>
      new Map<string, AutomatonState>(
        (payload?.states ?? []).map((state) => [state.id, state] as const),
      ),
    [payload],
  );
  const currentState = step
    ? (stateById.get(step.currentStateId) ?? null)
    : null;
  const isFinished =
    constructionSteps.length > 0 && stepIndex >= constructionSteps.length - 1;

  // advance one event per timeout; cleanup prevents overlapping timers when playback state changes
  useEffect(() => {
    if (!isPlaying || constructionSteps.length === 0) return;
    if (stepIndex >= constructionSteps.length - 1) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setTimeout(
      () => setStepIndex((current) => current + 1),
      playbackSpeed,
    );

    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIndex, constructionSteps.length, playbackSpeed]);

  /**
   *  Starts, pauses, or restarts playback depending on the current step
   *  @returns None
   */
  function togglePlayback() {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (isFinished) setStepIndex(0);

    setIsPlaying(true);
  }

  /**
   *  Saves the current table as a draft query parameter before returning to the editor
   *  @returns None
   */
  function goBackToEditor() {
    const draft = payload
      ? JSON.stringify({
          inputSymbols: payload.inputSymbols,
          states: payload.states.map((state) => ({
            id: state.id,
            name: state.name,
            isAccepting: state.isAccepting,
            transitions: state.transitions,
          })),
        })
      : "";
    window.location.href = draft ? `/?draft=${encodeURIComponent(draft)}` : "/";
  }

  // display error page
  if (!payload || !kind || !step) {
    return (
      <main className="app-shell error-page">
        <section className="editor-card error-card">
          <p>
            {decoded.error ??
              "The submitted automaton does not contain a state to visualize."}
          </p>
          <a className="primary-link" href="/">
            Return to transition table
          </a>
        </section>
      </main>
    );
  }

  const progress = ((stepIndex + 1) / constructionSteps.length) * 100;
  const activeCellText =
    step.symbolIndex === null
      ? ""
      : (payload.inputSymbols[step.symbolIndex] ?? "");

  return (
    <main className="app-shell visualizer-page">
      <section
        className={`automaton-summary kind-${kind === "ε-NFA" ? "epsilon-nfa" : kind.toLowerCase()}`}
      >
        <div className="automaton-type-label">
          CLASSIFIED AUTOMATON
          <button
            type="button"
            className="secondary-button header-edit-button"
            onClick={goBackToEditor}
          >
            ← Edit table
          </button>
        </div>
        <div className="automaton-summary-main">
          <div>
            <h2>{kind}</h2>
            <p>{describeKind(kind)}</p>
          </div>
          <div className="summary-stats">
            <div>
              <strong>{payload.states.length}</strong>
              <span>States</span>
            </div>
            <div>
              <strong>{payload.inputSymbols.length}</strong>
              <span>Input symbols</span>
            </div>
            <div>
              <strong>
                {payload.states.filter((state) => state.isAccepting).length}
              </strong>
              <span>Accepting</span>
            </div>
          </div>
        </div>
      </section>

      <section className="visualizer-layout">
        <div className="graph-panel panel-card">
          <div className="panel-heading graph-panel-heading">
            <div>
              <h2>Automaton Construction Animation</h2>
            </div>
            <div className="graph-legend">
              <span>
                <i className="legend-start" /> Start
              </span>
              <span>
                <i className="legend-accept" /> Accepting
              </span>
            </div>
          </div>

          <div
            className="trace-toolbar"
            aria-label="Construction playback controls"
          >
            <div className="trace-buttons">
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((index) => Math.max(0, index - 1));
                }}
                disabled={stepIndex <= 0}
                aria-label="Previous construction step"
                title="Previous step"
              >
                ←
              </button>
              <button
                type="button"
                className="play-button"
                onClick={togglePlayback}
              >
                {isPlaying ? "Ⅱ Pause" : isFinished ? "↻ Replay" : "▶ Play"}
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex((index) =>
                    Math.min(constructionSteps.length - 1, index + 1),
                  );
                }}
                disabled={isFinished}
                aria-label="Next construction step"
                title="Next step"
              >
                →
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => {
                  setIsPlaying(false);
                  setStepIndex(0);
                }}
                aria-label="Reset construction"
                title="Reset"
              >
                ↺
              </button>
            </div>
            <label className="playback-speed">
              Speed
              <select
                value={playbackSpeed}
                onChange={(event) =>
                  setPlaybackSpeed(Number(event.target.value))
                }
              >
                <option value={2000}>0.5×</option>
                <option value={1200}>1×</option>
                <option value={700}>1.5×</option>
                <option value={400}>2×</option>
              </select>
            </label>
          </div>

          <div
            className="construction-progress"
            aria-label={`Construction progress ${Math.round(progress)} percent`}
          >
            <div style={{ width: `${progress}%` }} />
          </div>

          <div className="trace-status" aria-live="polite">
            <span className="trace-step-count">
              Step {stepIndex + 1} / {constructionSteps.length}
            </span>
            <div className="trace-step-copy">
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
              {currentState && (
                <span className="trace-current-state">
                  Current table row: {currentState.name}
                  {currentState.isAccepting ? " · accepting" : ""}
                  {currentState.isStart ? " · start" : ""}
                  {step.symbolIndex !== null
                    ? ` · input ${isEpsilonSymbol(activeCellText) ? "ε" : activeCellText}`
                    : ""}
                </span>
              )}
            </div>
          </div>

          <AutomatonGraph payload={payload} edges={graphEdges} step={step} />
          {isFinished && (
            <div className="construction-complete">
              <strong>Construction complete.</strong>
            </div>
          )}
        </div>

        <aside className="table-panel panel-card">
          <div className="panel-heading">
            <h2>Transition table</h2>
          </div>
          <div className="compact-table-scroll">
            <table className="compact-transition-table">
              <thead>
                <tr>
                  <th scope="col">State</th>
                  {payload.inputSymbols.map((symbol, index) => (
                    <th key={`${symbol}-${index}`} scope="col">
                      {isEpsilonSymbol(symbol) ? "ε" : symbol}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {payload.states.map((state) => {
                  const isActiveRow = state.id === step.currentStateId;
                  return (
                    <tr
                      key={state.id}
                      className={isActiveRow ? "is-active-row" : ""}
                    >
                      <th scope="row">
                        <StatePill state={state} />
                      </th>
                      {payload.inputSymbols.map((_, index) => {
                        const activeCell =
                          isActiveRow && step.symbolIndex === index;
                        const text = state.transitions[index] ?? "";
                        return (
                          <td
                            key={`${state.id}-${index}`}
                            className={activeCell ? "is-active-cell" : ""}
                          >
                            {text || (
                              <span className="empty-transition">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-key">
            <span>
              <b>→</b> Start state
            </span>
            <span>
              <b>*</b> Accepting state
            </span>
            <span>
              <b>—</b> No transition
            </span>
          </div>

          {/* To check how JSON is constructed */}
          {/* <details className="json-details">
            <summary>View transferred JSON</summary>
            <pre>{JSON.stringify(payload, null, 2)}</pre>
          </details> */}
        </aside>
      </section>

      <RegexEquivalencePanel payload={payload} />
    </main>
  );
}
