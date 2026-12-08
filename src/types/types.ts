/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

/**
 *  Single state row in the transition table
 */
export type TransitionTableState = {
  id: string;
  name: string;
  isAccepting: boolean;
  transitions: string[];
};

/**
 *  Complete editable table; one alphabet column per transition entry
 */
export type TransitionTableData = {
  inputSymbols: string[];
  states: TransitionTableState[];
};

/**
 *  A table state extended with the marker that identifies the start state
 */
export type AutomatonState = TransitionTableState & {
  isStart: boolean;
};

/** 
 *  JSON payload sent from the editor to /visualize through the URL query string
 */
export type AutomatonPayload = {
  inputSymbols: string[];
  startStateId: string;
  states: AutomatonState[];
};

/**
 *  Classification labels displayed by the visualizer
 */
export type AutomatonKind = 'DFA' | 'NFA' | 'ε-NFA';
