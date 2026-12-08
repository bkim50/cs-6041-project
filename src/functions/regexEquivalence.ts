/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import type { AutomatonPayload } from '../types/types';
import { destinationsFromText, isEpsilonSymbol } from '../functions/functions';

const EPSILON = '\u0000';

// bound the work done in the browser; hitting this limit is inconclusive, not equivalent
const DEFAULT_PRODUCT_STATE_LIMIT = 50_000;
const MAX_EXPRESSION_LENGTH = 1_000;

/** 
 *  syntax-tree nodes produced by the regular-expression parser 
 */
type RegexNode =
  | { type: 'symbol'; value: string }
  | { type: 'epsilon' }
  | { type: 'empty' }
  | { type: 'union'; left: RegexNode; right: RegexNode }
  | { type: 'concat'; left: RegexNode; right: RegexNode }
  | { type: 'star'; child: RegexNode };

/** 
 *  tokens recognized from the entered expression
 */
type Token =
  | { type: 'symbol'; value: string }
  | { type: 'epsilon' }
  | { type: 'empty' }
  | { type: 'operator'; value: '|' | '*' | '+' | '?' | '(' | ')' };

/** 
 *  start and accepting state of a Thompson-construction fragment
 */
type Fragment = { start: number; accept: number };

/** 
 *  internal NFA representation; each state/symbol can have a set of destinations
 */
type NFA = {
  start: number;
  accepting: Set<number>;
  transitions: Map<number, Map<string, Set<number>>>;
  alphabet: string[];
};

/**
 *  possible outcomes returned by the equivalence checker
 */
export type EquivalenceResult =
  | { status: 'equivalent'; exploredProductStates: number }
  | {
      status: 'different';
      witness: string[];
      automatonAccepts: boolean;
      expressionAccepts: boolean;
      exploredProductStates: number;
    }
  | { status: 'limit'; exploredProductStates: number; limit: number }
  | { status: 'invalid'; message: string };

/**
 *  Converts expression text into tokens, matching symbols against the automaton's alphabet
 *  @param expression a user-entered regular expression
 *  @param alphabet non-epsilon input symbols allowed in the expression
 *  @returns ordered expression tokens; throws an error for unsupported input
 */
function tokenize(expression: string, alphabet: string[]): Token[] {
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new Error(`The regular expression is too long. Limit it to ${MAX_EXPRESSION_LENGTH} characters.`);
  }

  // longest-match first avoids splitting a multi-character alphabet symbol too early
  const symbols = [...new Set(alphabet)].sort((a, b) => b.length - a.length);
  const tokens: Token[] = [];

  let index = 0;

  while (index < expression.length) {
    const character = expression[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }

    if ('|*+?()'.includes(character)) {
      tokens.push({ type: 'operator', value: character as '|' | '*' | '+' | '?' | '(' | ')' });
      index += 1;
      continue;
    }

    if (character === '∅') {
      tokens.push({ type: 'empty' });
      index += 1;
      continue;
    }

    if (character === 'ε' || character === 'λ') {
      tokens.push({ type: 'epsilon' });
      index += 1;
      continue;
    }

    // braces force an exact alphabet token, 
    // resolving ambiguous multi-character alphabets, e.g. {a}{b} when "ab" is also a symbol
    if (character === '{') {
      const closing = expression.indexOf('}', index + 1);

      if (closing < 0) throw new Error(`Missing } for the symbol beginning at position ${index + 1}.`);

      const value = expression.slice(index + 1, closing);

      if (!value) throw new Error('An explicitly named symbol cannot be empty.');
      if (!alphabet.includes(value)) throw new Error(`The symbol "${value}" is not in the automaton's input alphabet.`);

      tokens.push({ type: 'symbol', value });
      index = closing + 1;

      continue;
    }

    // backslash also allows a one-character operator to be used as a literal symbol 
    // when that exact symbol exists in the automaton alphabet
    if (character === '\\') {
      const value = expression[index + 1];

      if (!value) throw new Error('A backslash at the end of the expression must escape a symbol.');
      if (!alphabet.includes(value)) throw new Error(`The escaped symbol "${value}" is not in the automaton's input alphabet.`);

      tokens.push({ type: 'symbol', value });
      index += 2;

      continue;
    }

    // the common epsilon spellings are reserved 
    // and are interpreted as the empty string, not as literal input symbols
    const remainder = expression.slice(index);
    const epsilonWord = /^(epsilon|eps|lambda)(?![A-Za-z0-9_])/i.exec(remainder);

    if (epsilonWord) {
      tokens.push({ type: 'epsilon' });
      index += epsilonWord[0].length;
      continue;
    }

    const matchedSymbol = symbols.find((symbol) => remainder.startsWith(symbol));

    if (matchedSymbol) {
      if (isEpsilonSymbol(matchedSymbol)) {
        throw new Error(`"${matchedSymbol}" is reserved for an epsilon transition. Use a different input-symbol name.`);
      }

      tokens.push({ type: 'symbol', value: matchedSymbol });
      index += matchedSymbol.length;

      continue;
    }

    throw new Error(`Unrecognized symbol near "${remainder.slice(0, 12)}" (position ${index + 1}). Check the automaton's input alphabet.`);
  }

  if (tokens.length === 0) throw new Error('Enter a regular expression before verifying equivalence.');
  return tokens;
}

/**
 *  Builds a syntax tree while enforcing postfix, concatenation, then union precedence
 */
class RegexParser {
  private position = 0;
  private readonly tokens: Token[];

  /**
   *  @param tokens tokens returned by tokenize
   */  
  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  /**
   *  Parses the complete expression and rejects unmatched or leftover tokens
   *  @returns the root node of the expression syntax tree
   */
  parse(): RegexNode {
    const node = this.parseUnion();

    if (this.position < this.tokens.length) {
      const token = this.tokens[this.position];

      throw new Error(token.type === 'operator' && token.value === ')'
        ? 'There is an unmatched closing parenthesis.'
        : 'Unexpected token at the end of the regular expression.');
    }

    return node;
  }

  /**
   *  @returns the next token without advancing the parser position
   */
  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  /**
   *  Parses `|` and `+`, the lowest-precedence operators
   *  @returns a syntax-tree node representing the union expression
   */
  private parseUnion(): RegexNode {
    let node = this.parseConcatenation();

    while (true) {
      const token = this.peek();

      if (token?.type !== 'operator' || (token.value !== '|' && token.value !== '+')) break;

      this.position += 1;
      const right = this.parseConcatenation();
      node = { type: 'union', left: node, right };
    }

    return node;
  }

  /**
   *  Parses adjacent expressions as concatenation
   *  @returns a syntax-tree node representing the concatenated expressions
   */
  private parseConcatenation(): RegexNode {
    const nodes: RegexNode[] = [];

    while (this.position < this.tokens.length) {
      const token = this.peek();

      if (token?.type === 'operator' && (token.value === ')' || token.value === '|' || token.value === '+')) break;

      nodes.push(this.parsePostfix());
    }

    if (nodes.length === 0) throw new Error('A union branch or parenthesized expression is empty. Use ε for the empty string or ∅ for the empty language.');

    return nodes.slice(1).reduce<RegexNode>((left, right) => ({ type: 'concat', left, right }), nodes[0]);
  }

  /**
   *  Applies `*` and `?` to the preceding atom or grouped expression
   *  @returns the syntax-tree node after its postfix operators are applied.
   */
  private parsePostfix(): RegexNode {
    let node = this.parseAtom();

    while (true) {
      const token = this.peek();

      if (token?.type !== 'operator' || (token.value !== '*' && token.value !== '?')) break;

      this.position += 1;

      if (token.value === '*') node = { type: 'star', child: node };
      else node = { type: 'union', left: { type: 'epsilon' }, right: node };
    }

    return node;
  }

  /**
   *  Parses a symbol, epsilon, empty language, or parenthesized expression
   *  @returns the syntax-tree node for the parsed atom
   */
  private parseAtom(): RegexNode {
    const token = this.peek();

    if (!token) throw new Error('The regular expression ends where a symbol or parenthesized expression was expected.');

    this.position += 1;

    if (token.type === 'symbol') return { type: 'symbol', value: token.value };
    if (token.type === 'epsilon') return { type: 'epsilon' };
    if (token.type === 'empty') return { type: 'empty' };
    if (token.value === '(') {
      const node = this.parseUnion();
      const closing = this.peek();

      if (!closing || closing.type !== 'operator' || closing.value !== ')') {
        throw new Error('A parenthesized expression is missing its closing ).');
      }

      this.position += 1;

      return node;
    }

    if (token.value === ')') throw new Error('There is an unmatched closing parenthesis.');

    throw new Error(`The operator "${token.value}" needs an expression before it.`);
  }
}

/**
 *  Recursively turns each syntax-tree node into an equivalent Thompson ε-NFA fragment
 *  @param root a parsed regular-expression syntax tree
 *  @param alphabet an input alphabet used by the expression
 *  @returns an ε-NFA equivalent to the regular expression
 */
function buildThompsonNFA(root: RegexNode, alphabet: string[]): NFA {
  let nextState = 0;
  const transitions = new Map<number, Map<string, Set<number>>>();

  /** 
   *  Allocate integer state IDs and initialize an empty transition map for each state
   *  @returns a new state ID with an empty outgoing-transition map 
   */
  const newState = () => {
    const state = nextState;
    nextState += 1;
    transitions.set(state, new Map());
    return state;
  };

  /** 
   * Store destinations in a set so repeated edges are not duplicated
   * @param from source state 
   * @param symbol input or epsilon label
   * @param to Destination state 
   * */
  const addEdge = (from: number, symbol: string, to: number) => {
    const bySymbol = transitions.get(from)!;
    const destinations = bySymbol.get(symbol) ?? new Set<number>();
    destinations.add(to);
    bySymbol.set(symbol, destinations);
  };


  const build = (node: RegexNode): Fragment => {
    // leaf nodes use two states; the empty-language leaf deliberately receives no edge
    if (node.type === 'symbol' || node.type === 'epsilon' || node.type === 'empty') {
      const start = newState();
      const accept = newState();

      if (node.type === 'symbol') addEdge(start, node.value, accept);
      if (node.type === 'epsilon') addEdge(start, EPSILON, accept);

      return { start, accept };
    }

    // concatenation links the first fragment to the second with an epsilon edge
    if (node.type === 'concat') {
      const left = build(node.left);
      const right = build(node.right);

      addEdge(left.accept, EPSILON, right.start);

      return { start: left.start, accept: right.accept };
    }

    // union branches from a new start state and joins at a new accepting state
    if (node.type === 'union') {
      const left = build(node.left);
      const right = build(node.right);
      const start = newState();
      const accept = newState();

      addEdge(start, EPSILON, left.start);
      addEdge(start, EPSILON, right.start);
      addEdge(left.accept, EPSILON, accept);
      addEdge(right.accept, EPSILON, accept);

      return { start, accept };
    }

    // Kleene star adds an empty-word path and a loop back through the child fragment
    const child = build(node.child);
    const start = newState();
    const accept = newState();

    addEdge(start, EPSILON, child.start);
    addEdge(start, EPSILON, accept);
    addEdge(child.accept, EPSILON, child.start);
    addEdge(child.accept, EPSILON, accept);

    return { start, accept };
  };

  const fragment = build(root);

  return {
    start: fragment.start,
    accepting: new Set([fragment.accept]),
    transitions,
    alphabet,
  };
}

/**
 *  Converts the submitted table into the same internal NFA format used for the expression
 *  @param payload automaton data received from the transition-table editor
 *  @param alphabet input symbols with epsilon labels removed
 *  @returns an NFA whose blank cells have no edges and whose epsilon columns are epsilon edges
 */
function buildAutomatonNFA(payload: AutomatonPayload, alphabet: string[]): NFA {
  const stateIndex = new Map(payload.states.map((state, index) => [state.id, index] as const));
  const nameToIndex = new Map(payload.states.map((state, index) => [state.name, index] as const));

  if (stateIndex.size !== payload.states.length || nameToIndex.size !== payload.states.length) {
    throw new Error('The automaton contains duplicate state identifiers or state names.');
  }

  const start = stateIndex.get(payload.startStateId);

  if (start === undefined) throw new Error('The automaton start state could not be found.');

  const transitions = new Map<number, Map<string, Set<number>>>();

  payload.states.forEach((_, index) => transitions.set(index, new Map()));
  payload.states.forEach((state, sourceIndex) => {
    payload.inputSymbols.forEach((symbol, columnIndex) => {
      // epsilon is an internal move, not a symbol consumed from the input word
      const label = isEpsilonSymbol(symbol) ? EPSILON : symbol;
      // an empty cell produces no destination; multiple names produce multiple NFA branches
      const destinations = destinationsFromText(state.transitions[columnIndex] ?? '');

      destinations.forEach((destinationName) => {
        const targetIndex = nameToIndex.get(destinationName);

        if (targetIndex === undefined) {
          throw new Error(`Transition from ${state.name} refers to unknown state "${destinationName}".`);
        }

        const bySymbol = transitions.get(sourceIndex)!;
        const targets = bySymbol.get(label) ?? new Set<number>();

        targets.add(targetIndex);
        bySymbol.set(label, targets);
      });
    });
  });

  return {
    start,
    accepting: new Set(payload.states.flatMap((state, index) => state.isAccepting ? [index] : [])),
    transitions,
    alphabet,
  };
}

/**
 *  Finds every state reachable from the input set using zero or more epsilon moves
 *  @param nfa a machine whose epsilon transitions are followed
 *  @param states starting set of states
 *  @returns the epsilon-closed set, including all starting states
 */
function epsilonClosure(nfa: NFA, states: Set<number>): Set<number> {
  const closure = new Set(states);
  const stack = [...states];

  while (stack.length > 0) {
    const state = stack.pop()!;
    const epsilonTargets = nfa.transitions.get(state)?.get(EPSILON);

    if (!epsilonTargets) continue;

    epsilonTargets.forEach((target) => {
      // the set prevents revisiting states when epsilon transitions contain cycles
      if (!closure.has(target)) {
        closure.add(target);
        stack.push(target);
      }
    });
  }

  return closure;
}

/**
 *  Computes one subset-DFA move: follow a symbol from every state, then take epsilon closure
 *  @param nfa original NFA
 *  @param states current epsilon-closed subset
 *  @param symbol an input symbol to consume
 *  @returns next epsilon-closed subset; the empty set acts as the implicit dead state
 */
function move(nfa: NFA, states: Set<number>, symbol: string): Set<number> {
  const destinations = new Set<number>();

  states.forEach((state) => {
    nfa.transitions.get(state)?.get(symbol)?.forEach((target) => destinations.add(target));
  });

  return epsilonClosure(nfa, destinations);
}

/**
 *  Creates a stable key for a subset so equivalent sets can be recognized in maps and sets
 *  @param states subset of NFA state IDs
 *  @returns sorted, comma-separated subset key
 */
function subsetKey(states: Set<number>): string {
  return [...states].sort((a, b) => a - b).join(',');
}

/**
 *  Creates a unique key for a pair of subset states in the product search
 *  @param left subset from the submitted automaton
 *  @param right subset from the regular-expression NFA
 *  @returns combined product-state key
 */
function pairKey(left: Set<number>, right: Set<number>): string {
  return `${subsetKey(left)}|${subsetKey(right)}`;
}

/**
 *  Checks whether a subset contains at least one accepting NFA state
 *  @param nfa a machine whose accepting states are checked
 *  @param states current subset of NFA states
 *  @returns True when the subset represents an accepting DFA state
 */
function acceptsSubset(nfa: NFA, states: Set<number>): boolean {
  for (const state of states) if (nfa.accepting.has(state)) return true;
  return false;
}

/**
 *  Follows predecessor links backwards to recover the input string reaching a mismatch
 *  @param finalKey a key of the mismatching product state
 *  @param predecessors map storing the previous pair and symbol for each discovered pair
 *  @returns the distinguishing string as an ordered list of alphabet symbols
 */
function reconstructWitness(
  finalKey: string,
  predecessors: Map<string, { previousKey: string; symbol: string }>,
): string[] {
  const witness: string[] = [];
  let key = finalKey;

  while (predecessors.has(key)) {
    const predecessor = predecessors.get(key)!;
    witness.push(predecessor.symbol);
    key = predecessor.previousKey;
  }

  return witness.reverse();
}

/**
 *  Decides equivalence by BFS over the product of the two "on-the-fly" subset DFAs
 *  A mismatch gives a distinguishing input string; exhausting the reachable product proves equivalence
 *  @param payload submitted DFA/NFA/ε-NFA data
 *  @param expression a regular expression to compare with the submitted machine
 *  @param productStateLimit the maximum number of product states to explore before returning inconclusive
 *  @returns equivalent, different with a shortest witness, limit reached, or invalid input
 */
export function verifyRegularExpressionEquivalence(
  payload: AutomatonPayload,
  expression: string,
  productStateLimit = DEFAULT_PRODUCT_STATE_LIMIT,
): EquivalenceResult {
  try {
    const alphabet = [...new Set(payload.inputSymbols.filter((symbol) => !isEpsilonSymbol(symbol)))];
    const tokens = tokenize(expression, alphabet);
    const syntaxTree = new RegexParser(tokens).parse();

    // build both machines as NFAs before comparing their deterministic subset states
    const expressionNFA = buildThompsonNFA(syntaxTree, alphabet);
    const automatonNFA = buildAutomatonNFA(payload, alphabet);

    // each subset-DFA starts at the epsilon closure of its NFA start state
    const initialLeft = epsilonClosure(automatonNFA, new Set([automatonNFA.start]));
    const initialRight = epsilonClosure(expressionNFA, new Set([expressionNFA.start]));
    const initialKey = pairKey(initialLeft, initialRight);
    const queue: Array<{ left: Set<number>; right: Set<number>; key: string }> = [
      { left: initialLeft, right: initialRight, key: initialKey },
    ];
    const visited = new Set<string>([initialKey]);
    const predecessors = new Map<string, { previousKey: string; symbol: string }>();
    let cursor = 0;

    // BFS checks product pairs in increasing input-string length, so the first witness is shortest
    while (cursor < queue.length) {
      const current = queue[cursor++];
      const automatonAccepts = acceptsSubset(automatonNFA, current.left);
      const expressionAccepts = acceptsSubset(expressionNFA, current.right);

      // different acceptance results prove that the two machines accept different languages
      if (automatonAccepts !== expressionAccepts) {
        return {
          status: 'different',
          witness: reconstructWitness(current.key, predecessors),
          automatonAccepts,
          expressionAccepts,
          exploredProductStates: visited.size,
        };
      }

      // apply the same input symbol to both machines to form the next product pair
      for (const symbol of alphabet) {
        const nextLeft = move(automatonNFA, current.left, symbol);
        const nextRight = move(expressionNFA, current.right, symbol);
        const key = pairKey(nextLeft, nextRight);

        // NOTE: the empty subset is kept as a normal visited state and represents a total DFA dead state
        if (visited.has(key)) continue;
        // stop safely before the product search exceeds its configured state budget.
        if (visited.size >= productStateLimit) {
          return { status: 'limit', exploredProductStates: visited.size, limit: productStateLimit };
        }

        visited.add(key);

        // save the previous pair and consumed symbol so a witness can be reconstructed later
        predecessors.set(key, { previousKey: current.key, symbol });
        queue.push({ left: nextLeft, right: nextRight, key });
      }
    }
    
    // no mismatch among all reachable product pairs means the languages are equivalent
    return { status: 'equivalent', exploredProductStates: visited.size };
  } catch (error) {
    return {
      status: 'invalid',
      message: error instanceof Error ? error.message : 'The expression could not be verified.',
    };
  }
}

/**
 *  Formats a distinguishing word for display, preserving multi-character alphabet symbols
 *  @param witness symbols that form the counterexample word
 *  @returns a readable string, using ε for the empty word and braces for multi-character symbols
 */
export function formatWitness(witness: string[]): string {
  if (witness.length === 0) return 'ε (empty string)';
  if (witness.every((symbol) => symbol.length === 1 && !/[\s{}]/.test(symbol))) return witness.join('');

  return witness.map((symbol) => `{${symbol}}`).join(' ');
}