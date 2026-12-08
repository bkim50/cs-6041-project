/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import type { AutomatonState, AutomatonPayload, AutomatonKind } from "../types/types"

/**
 *  Keeps state names and input symbols as single tokens
 *  @param value the original label
 *  @returns the label with whitespace and commas removed
 */
export function normalizeSingleWord(value: string): string {
  // a comma is reserved as the separator between destination state names
  return value.replace(/[\s,]+/g, '');
}

/**
 *  Standardizes destination separators and removes duplicate or leading/trailing commas
 *  @param value a raw transition-cell text
 *  @returns normalized comma-separated text
 */
export function normalizeTransitionText(value: string): string {
  return value
    .replace(/[\s]+/g, ',')
    .replace(/,+/g, ',')
    .replace(/^,|,$/g, '');
}

/**
 *  Converts a transition cell into its distinct destination state names
 *  @param value a transition-cell text
 *  @returns destination names, or an empty array when the cell is blank
 */
export function destinationsFromText(value: string): string[] {
  const normalized = normalizeTransitionText(value);

  if (!normalized) return [];

  return [...new Set(normalized.split(',').map((item) => item.trim()).filter(Boolean))];
}

/**
 *  Recognizes the epsilon labels supported by the transition-table editor
 *  @param symbol an input-column label
 *  @returns True when the label means a move that consumes no input
 */
export function isEpsilonSymbol(symbol: string): boolean {
  const normalized = symbol.trim().toLocaleLowerCase();

  return ['ε', 'epsilon', 'eps'].includes(normalized);
}

/**
 *  Classifies a table as DFA, NFA, or ε-NFA using the project's transition-cell rules
 *  @param payload submitted automaton data
 *  @returns the detected automaton kind
 */
export function classifyAutomaton(payload: AutomatonPayload): AutomatonKind {
  if (payload.inputSymbols.some(isEpsilonSymbol)) return 'ε-NFA';

  // every state/input cell must contain exactly one destination to be classified as a DFA
  const allPairsHaveExactlyOneDestination = payload.states.every((state) =>
    payload.inputSymbols.every((_, columnIndex) =>
      destinationsFromText(state.transitions[columnIndex] ?? '').length === 1,
    ),
  );

  return allPairsHaveExactlyOneDestination ? 'DFA' : 'NFA';
}

/**
 *  Guards the visualizer against malformed JSON before it reads state or transition fields
 *  @param value a value parsed from the URL query string
 *  @returns True when all required payload fields have the expected types
 */
export function isAutomatonPayload(value: unknown): value is AutomatonPayload {
  if (!value || typeof value !== 'object') return false;

  const candidate = value as Partial<AutomatonPayload>;
  
  if (!Array.isArray(candidate.inputSymbols) || !Array.isArray(candidate.states)) return false;
  if (typeof candidate.startStateId !== 'string' || candidate.states.length === 0) return false;
  if (!candidate.inputSymbols.every((item) => typeof item === 'string')) return false;

  return candidate.states.every((state) => {
    if (!state || typeof state !== 'object') return false;

    const row = state as Partial<AutomatonState>;

    return (
      typeof row.id === 'string' &&
      typeof row.name === 'string' &&
      typeof row.isAccepting === 'boolean' &&
      typeof row.isStart === 'boolean' &&
      Array.isArray(row.transitions) &&
      row.transitions.every((transition) => typeof transition === 'string')
    );
  });
}