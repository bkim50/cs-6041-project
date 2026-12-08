/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import { useState, type FormEvent } from "react";
import { TransitionTable } from "./components/TransitionTable";
import type { AutomatonPayload, TransitionTableData } from "./types/types";
import {
  destinationsFromText,
  normalizeSingleWord,
  normalizeTransitionText,
} from "./functions/functions";
import { VisualizePage } from "./pages/VisualizePage";

// smallest starting automaton: one state and one input-symbol column
const DEFAULT_TABLE: TransitionTableData = {
  inputSymbols: ["0"],
  states: [
    { id: "state-0", name: "q0", isAccepting: false, transitions: [""] },
  ],
};

/**
 *  Restore an editor draft from the URL and falls back to the default table if it is missing or invalid
 *  @returns a validated transition-table draft
 */
function readDraftFromUrl(): TransitionTableData {
  const raw = new URLSearchParams(window.location.search).get("draft");

  if (!raw) return DEFAULT_TABLE;

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!parsed || typeof parsed !== "object") return DEFAULT_TABLE;

    const candidate = parsed as Partial<TransitionTableData>;

    if (
      !Array.isArray(candidate.inputSymbols) ||
      !Array.isArray(candidate.states)
    )
      return DEFAULT_TABLE;

    if (!candidate.inputSymbols.every((symbol) => typeof symbol === "string"))
      return DEFAULT_TABLE;

    if (
      !candidate.states.every(
        (state) =>
          state &&
          typeof state.id === "string" &&
          typeof state.name === "string" &&
          Array.isArray(state.transitions) &&
          state.transitions.every(
            (transition) => typeof transition === "string",
          ),
      )
    )
      return DEFAULT_TABLE;

    return {
      inputSymbols: candidate.inputSymbols,
      states: candidate.states.map((state) => ({
        id: state.id,
        name: state.name,
        isAccepting: Boolean(state.isAccepting),
        transitions: state.transitions,
      })),
    };
  } catch {
    return DEFAULT_TABLE;
  }
}

/**
 *  Holds the editable table, validates submissions, and sends valid automaton data to the visualizer
 *  @returns the transition-table editor page
 */
function EditorPage() {
  const [table, setTable] = useState<TransitionTableData>(() =>
    readDraftFromUrl(),
  );
  const [errors, setErrors] = useState<string[]>([]);

  /**
   *  Normalizes and validates the table, then serializes it as the visualizer payload
   *  @param event form submission event
   *  @returns None
   */
  function submitTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // normalize labels and destination lists before checking the table
    const prepared: TransitionTableData = {
      inputSymbols: table.inputSymbols.map(normalizeSingleWord),
      states: table.states.map((state) => ({
        ...state,
        name: normalizeSingleWord(state.name),
        isAccepting: Boolean(state.isAccepting),
        transitions: state.transitions.map(normalizeTransitionText),
      })),
    };

    // keep the first row/column useful even if the user has cleared their labels
    if (prepared.inputSymbols.length > 0 && !prepared.inputSymbols[0])
      prepared.inputSymbols[0] = "0";
    if (prepared.states.length > 0 && !prepared.states[0].name)
      prepared.states[0].name = "q0";
    setTable(prepared);

    /*
      ensure state names and input symbols are unique
      otherwise, track corresponding error
    */

    const nextErrors: string[] = [];
    const stateNames = prepared.states.map((state) => state.name);
    const nameSet = new Set<string>();

    prepared.states.forEach((state, index) => {
      if (!state.name)
        nextErrors.push(`State row ${index + 1} needs a state name.`);
      const comparableName = state.name.toLocaleLowerCase();
      if (state.name && nameSet.has(comparableName)) {
        nextErrors.push(
          `State name "${state.name}" is duplicated. Each state must have a unique name.`,
        );
      }
      if (state.name) nameSet.add(comparableName);
    });

    const symbolSet = new Set<string>();

    prepared.inputSymbols.forEach((symbol, index) => {
      if (!symbol)
        nextErrors.push(`Input symbol column ${index + 1} needs a symbol.`);
      if (symbol && symbolSet.has(symbol))
        nextErrors.push(`Input symbol "${symbol}" is duplicated.`);
      if (symbol) symbolSet.add(symbol);
    });

    /*
      ensure every listed destination refer to a state defined in this table
      otherwise, track corresponding error
    */

    const knownNames = new Set(stateNames.filter(Boolean));

    prepared.states.forEach((state) => {
      state.transitions.forEach((transition, columnIndex) => {
        const symbol =
          prepared.inputSymbols[columnIndex] || `column ${columnIndex + 1}`;
        for (const destination of destinationsFromText(transition)) {
          if (!knownNames.has(destination)) {
            nextErrors.push(
              `Transition from ${state.name || "an unnamed state"} on "${symbol}" refers to unknown state "${destination}".`,
            );
          }
        }
      });
    });

    if (nextErrors.length > 0) {
      setErrors([...new Set(nextErrors)]);
      return;
    }

    setErrors([]);

    // the paylod, where the first row is the start staet and accepting-state flags are preserved separately
    const payload: AutomatonPayload = {
      inputSymbols: prepared.inputSymbols,
      startStateId: prepared.states[0].id,
      states: prepared.states.map((state, index) => ({
        ...state,
        isStart: index === 0,
        isAccepting: Boolean(state.isAccepting),
      })),
    };

    // ecode the complete table as JSON in the URL so the visualizer can read or refresh it
    const params = new URLSearchParams();
    params.set("data", JSON.stringify(payload));
    window.location.href = `/visualize?${params.toString()}`;
  }

  return (
    <main className="app-shell editor-page">
      <section className="editor-card">
        <form onSubmit={submitTable}>
          <TransitionTable
            value={table}
            onChange={(next) => {
              setTable(next);
              if (errors.length) setErrors([]);
            }}
          />

          {errors.length > 0 && (
            <div className="validation-errors" role="alert">
              <strong>ERROR</strong>
              <ul>
                {errors.map((error, index) => (
                  <li key={`${index}-${error}`}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="submit-row">
            <button className="primary-button" type="submit">
              Submit &amp; visualize <span aria-hidden="true">→</span>
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

/**
 *  Selects the editor or visualizer based on the current URL path
 *  @returns the page matching the current route
 */
export default function App() {
  return window.location.pathname.startsWith("/visualize") ? (
    <VisualizePage />
  ) : (
    <EditorPage />
  );
}
