/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import { useRef, type ChangeEvent, type KeyboardEvent } from "react";
import type { TransitionTableData } from "../types/types";
import {
  normalizeSingleWord,
  normalizeTransitionText,
} from "../functions/functions";
import "./TransitionTable.css";

/**
 *  values and change callback supplied by the parent editor
 */
type TransitionTableProps = {
  value: TransitionTableData;
  onChange: (nextValue: TransitionTableData) => void;
};

/**
 *  Renders and edits the state/input table used to describe a finite automaton
 *  @param value current table data
 *  @param onChange callback that sends an updated table to the parent
 *  @returns the interactive transition-table section
 */
export function TransitionTable({ value, onChange }: TransitionTableProps) {
  // temporarily hold spaces as a caret position so a transition
  // never visibly ends in a comma while the user is perparing to neter the next state
  const pendingSeparators = useRef<Map<string, number>>(new Map());
  const transitionKey = (stateId: string, columnIndex: number) =>
    `${stateId}:${columnIndex}`;

  /**
   *  Updates one alphabet symbol while keeping it a single token
   *  @param columnIndex a column to update
   *  @param raw a new symbol text
   *  @returns None
   */
  function updateInputSymbol(columnIndex: number, raw: string) {
    const inputSymbols = value.inputSymbols.map((symbol, index) =>
      index === columnIndex ? normalizeSingleWord(raw) : symbol,
    );
    onChange({ ...value, inputSymbols });
  }

  /**
   *  Updates the visible name of one state without changing its internal identifier
   *  @param stateId Internal ID of the state to rename
   *  @param raw a new state-name text
   *  @returns None
   */
  function updateStateName(stateId: string, raw: string) {
    onChange({
      ...value,
      states: value.states.map((state) =>
        state.id === stateId
          ? { ...state, name: normalizeSingleWord(raw) }
          : state,
      ),
    });
  }

  /**
   *  Replaces one state's destination list for a specific input-symbol compumn
   *  @param stateId a state whose transition should change
   *  @param columnIndex an input-symbol column to update
   *  @param nextText a new destination-list text
   *  @returns None
   */
  function updateTransition(
    stateId: string,
    columnIndex: number,
    nextText: string,
  ) {
    onChange({
      ...value,
      states: value.states.map((state) => {
        if (state.id !== stateId) return state;
        const transitions = state.transitions.slice();
        transitions[columnIndex] = nextText;
        return { ...state, transitions };
      }),
    });
  }

  /**
   *  Treats space or comma as a destination separator while preserving the insertion position
   *  @param stateId a state whose transition cell is being edited
   *  @param columnIndex an input-symbol column being edited
   *  @param currentTransition current text in that cell
   *  @param event a keyboard event from the transition input
   *  @returns None
   */
  function handleTransitionKeyDown(
    stateId: string,
    columnIndex: number,
    currentTransition: string,
    event: KeyboardEvent<HTMLInputElement>,
  ) {
    const key = transitionKey(stateId, columnIndex);

    if (event.key === " " || event.key === ",") {
      event.preventDefault();
      const input = event.currentTarget;
      const start = input.selectionStart ?? currentTransition.length;
      const end = input.selectionEnd ?? start;
      const base =
        currentTransition.slice(0, start) + currentTransition.slice(end);

      if (start !== end)
        updateTransition(stateId, columnIndex, normalizeTransitionText(base));

      const beforeRaw = currentTransition.slice(0, start);
      const afterRaw = currentTransition.slice(end);
      const before = beforeRaw.replace(/,+$/, "");

      if (
        before.length > 0 &&
        !beforeRaw.endsWith(",") &&
        !afterRaw.startsWith(",")
      ) {
        pendingSeparators.current.set(key, before.length);
      } else {
        pendingSeparators.current.delete(key);
      }
      return;
    }

    if (
      event.key === "Backspace" ||
      event.key === "Delete" ||
      event.key === "Escape"
    ) {
      pendingSeparators.current.delete(key);
    }
  }

  /**
   *  Normalizes typed or pasted destination text and writes it back to the table
   *  @param stateId a state whose transition cell changed
   *  @param columnIndex an input-symbol column that changed
   *  @param currentTransition previous cell text
   *  @param event a change event from the transition input
   *  @returns None
   */
  function handleTransitionChange(
    stateId: string,
    columnIndex: number,
    currentTransition: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const key = transitionKey(stateId, columnIndex);
    const raw = event.currentTarget.value;
    const pendingPosition = pendingSeparators.current.get(key);
    let next = raw;

    if (pendingPosition !== undefined) {
      pendingSeparators.current.delete(key);

      if (raw !== currentTransition) {
        const position = Math.max(0, Math.min(pendingPosition, raw.length));
        next =
          raw.slice(0, position) +
          (raw[position] === "," ? "" : ",") +
          raw.slice(position);
      }
    }

    next = normalizeTransitionText(next);
    updateTransition(stateId, columnIndex, next);
  }

  /**
   *  Toggles whether the selected state is accepting
   *  @param stateId Internal ID of the state to toggle
   *  @returns None
   */
  function toggleAcceptingState(stateId: string) {
    onChange({
      ...value,
      states: value.states.map((state) =>
        state.id === stateId
          ? { ...state, isAccepting: !state.isAccepting }
          : state,
      ),
    });
  }

  /**
   *  Adds a new input column and a matching empty transition cell to every state
   *  @returns None
   */
  function addInputSymbol() {
    onChange({
      inputSymbols: [...value.inputSymbols, ""],
      states: value.states.map((state) => ({
        ...state,
        transitions: [...state.transitions, ""],
      })),
    });
  }

  /**
   *  Removes the final input column and its matching transition cells; at least one column remains
   *  @returns None
   */
  function removeInputSymbol() {
    if (value.inputSymbols.length <= 1) return;

    onChange({
      inputSymbols: value.inputSymbols.slice(0, -1),
      states: value.states.map((state) => ({
        ...state,
        transitions: state.transitions.slice(0, -1),
      })),
    });
  }

  /**
   *  Adds a state with an unused ID/name and one empty transition for each input symbol
   *  @returns None
   */
  function addState() {
    let idIndex = 0;

    while (value.states.some((state) => state.id === `state-${idIndex}`))
      idIndex += 1;

    let nameIndex = 0;

    while (value.states.some((state) => state.name === `q${nameIndex}`))
      nameIndex += 1;

    onChange({
      ...value,
      states: [
        ...value.states,
        {
          id: `state-${idIndex}`,
          name: `q${nameIndex}`,
          isAccepting: false,
          transitions: value.inputSymbols.map(() => ""),
        },
      ],
    });
  }

  /**
   *  Removes the final state row while preserving at least one state
   *  @returns None
   */
  function removeState() {
    if (value.states.length <= 1) return;

    onChange({ ...value, states: value.states.slice(0, -1) });
  }

  // to hide delete controls when removing an item would leave an invalid empty dimension
  const canRemoveColumn = value.inputSymbols.length > 1;
  const canRemoveRow = value.states.length > 1;

  return (
    <section
      className="transition-table-section"
      aria-labelledby="transition-table-title"
    >
      <div className="transition-table-heading">
        <div>
          <h2 id="transition-table-title">Transition table</h2>
          <p>
            Define a finite automaton (DFA, NFA, or ε-NFA.) with a transition
            table.
          </p>
          <div className="transition-table-help">
            <ul>
              <li>
                <strong>Start:</strong> only the first row is the start
                state.{" "}
              </li>
              <li>
                <strong>Accepting:</strong> <code>*</code> toggles on
                double-click.{" "}
              </li>
              <li>
                <strong>Transitions:</strong> use <code>q1,q2,q3</code>; spaces
                between destination names become commas. Leave a transition
                blank to indicate no transition for that input.
              </li>
            </ul>
          </div>
          <div className="transition-table-help">
            Requirements:
            <ul>
              <li>
                Added <code>state</code> row and <code>input</code> column
                require a unique name (no duplicate)
              </li>
              <li>Every transition must contain only defined state(s)</li>
            </ul>
          </div>
        </div>
        <span className="start-state-note">
          <span aria-hidden="true">→</span> Start state
        </span>
      </div>

      <div className="transition-table-layout">
        <div
          className="transition-table-scroll"
          role="region"
          aria-label="Scrollable transition table"
          tabIndex={0}
        >
          <table className="transition-table">
            <thead>
              <tr>
                <th className="transition-table-corner" scope="col">
                  State / Input
                </th>
                {value.inputSymbols.map((symbol, columnIndex) => (
                  <th key={`input-${columnIndex}`} scope="col">
                    <input
                      aria-label={`Input symbol ${columnIndex + 1}`}
                      type="text"
                      value={symbol}
                      placeholder={`Symbol ${columnIndex + 1}`}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) =>
                        updateInputSymbol(columnIndex, event.target.value)
                      }
                      onKeyDown={(event) => {
                        if (event.key === " ") event.preventDefault();
                      }}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {value.states.map((state, rowIndex) => (
                <tr key={state.id}>
                  <th
                    scope="row"
                    className={`transition-table-state-heading${rowIndex === 0 ? " is-start-state" : ""}`}
                    title="Double-click to toggle accepting state"
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      toggleAcceptingState(state.id);
                    }}
                  >
                    <div className="transition-table-state-content">
                      {rowIndex === 0 && (
                        <span
                          className="transition-table-start-marker"
                          aria-label="Start state"
                        >
                          →
                        </span>
                      )}
                      {state.isAccepting && (
                        <span
                          className="transition-table-accepting-marker"
                          aria-label="Accepting state"
                        >
                          *
                        </span>
                      )}
                      <input
                        aria-label={`Current state ${rowIndex + 1}${rowIndex === 0 ? ", start state" : ""}${state.isAccepting ? ", accepting state" : ""}. Double-click to toggle accepting`}
                        type="text"
                        value={state.name}
                        placeholder={`q${rowIndex}`}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) =>
                          updateStateName(state.id, event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === " ") event.preventDefault();
                        }}
                      />
                    </div>
                  </th>
                  {value.inputSymbols.map((symbol, columnIndex) => {
                    const transition = state.transitions[columnIndex] ?? "";
                    const key = transitionKey(state.id, columnIndex);
                    return (
                      <td key={`${state.id}-input-${columnIndex}`}>
                        <input
                          aria-label={`Transition from ${state.name || `state ${rowIndex + 1}`} on input ${symbol || `symbol ${columnIndex + 1}`}`}
                          type="text"
                          value={transition}
                          placeholder="e.g. q1 or q1,q2"
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) =>
                            handleTransitionChange(
                              state.id,
                              columnIndex,
                              transition,
                              event,
                            )
                          }
                          onKeyDown={(event) =>
                            handleTransitionKeyDown(
                              state.id,
                              columnIndex,
                              transition,
                              event,
                            )
                          }
                          onBlur={() => pendingSeparators.current.delete(key)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          className="transition-table-column-controls"
          aria-label="Column controls"
        >
          <button
            className="transition-table-control-button"
            type="button"
            onClick={addInputSymbol}
            aria-label="Add input symbol column"
            title="Add input symbol column"
          >
            <span className="control-sign" aria-hidden="true">
              +
            </span>
            <span>Input</span>
          </button>
          {canRemoveColumn && (
            <button
              className="transition-table-control-button is-delete"
              type="button"
              onClick={removeInputSymbol}
              aria-label="Delete last input symbol column"
              title="Delete last input symbol column"
            >
              <span className="control-sign" aria-hidden="true">
                −
              </span>
              <span>Input</span>
            </button>
          )}
        </div>
      </div>

      <div className="transition-table-footer">
        <div
          className="transition-table-row-controls"
          aria-label="Row controls"
        >
          <button
            className="transition-table-control-button"
            type="button"
            onClick={addState}
            aria-label="Add state row"
            title="Add state row"
          >
            <span className="control-sign" aria-hidden="true">
              +
            </span>
            <span>State</span>
          </button>
          {canRemoveRow && (
            <button
              className="transition-table-control-button is-delete"
              type="button"
              onClick={removeState}
              aria-label="Delete last state row"
              title="Delete last state row"
            >
              <span className="control-sign" aria-hidden="true">
                −
              </span>
              <span>State</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
