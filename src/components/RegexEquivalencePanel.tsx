/**
 *  Name:         Brien Kim
 *  Class:        CS 6041/W01
 *  Term:         Fall 2026
 *  Instructor:   Prof. Paola Spoletini
 *  Assignment:   Project (Track A)
 *  IDE Name:     Visual Studio Code
 */

import { useState, type FormEvent } from "react";
import type { AutomatonPayload } from "../types/types";
import { isEpsilonSymbol } from "../functions/functions";
import {
  formatWitness,
  verifyRegularExpressionEquivalence,
  type EquivalenceResult,
} from "../functions/regexEquivalence";
import "./RegexEquivalencePanel.css";

/** Automaton payload supplied to the equivalence-checking panel */
type Props = { payload: AutomatonPayload };

/**
 *  Accepts a regular expression, runs the equivalence checker, and displays its result or witness
 *  @param payload submitted automaton to compare against the expression
 *  @returns the regular-expression verification panel
 */
export function RegexEquivalencePanel({ payload }: Props) {
  // epsilon labels are transitions, not symbols that can appear in an input string
  const alphabet = payload.inputSymbols.filter(
    (symbol) => !isEpsilonSymbol(symbol),
  );

  // keep the entered expression and its latest verification result in component state
  const [expression, setExpression] = useState("");
  const [result, setResult] = useState<EquivalenceResult | null>(null);

  /**
   *  Runs the language-equivalence algorithm for the current expression
   *  @param event a form submission event
   *  @returns None
   */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(verifyRegularExpressionEquivalence(payload, expression));
  }

  return (
    <section
      className="regex-panel panel-card"
      aria-labelledby="regex-panel-title"
    >
      <div className="panel-heading">
        <div>
          <h2 id="regex-panel-title">Regular Expression Verification</h2>
          <p>
            Check whether an expression describes exactly the language accepted
            by this automaton.
          </p>
        </div>
      </div>

      <form className="regex-form" onSubmit={submit}>
        <label htmlFor="regular-expression-input">Regular expression</label>
        <div className="regex-input-row">
          <input
            id="regular-expression-input"
            type="text"
            value={expression}
            onChange={(event) => {
              setExpression(event.target.value);
              setResult(null);
            }}
            placeholder="Example: (0|1)*01"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="regex-syntax-help"
          />
          <button
            className="primary-button"
            type="submit"
            disabled={!expression.trim()}
          >
            Verify equivalence
          </button>
        </div>
        <div id="regex-syntax-help" className="regex-syntax-help">
          <span>
            <b>| or +</b> union
          </span>
          <span>
            <b>concatenation</b> implicit, e.g. 01
          </span>
          <span>
            <b>*</b> Kleene star
          </span>
          <span>
            <b>?</b> optional (sugar)
          </span>
          <span>
            <b>( )</b> grouping
          </span>
          <span>
            <b>ε</b> empty string
          </span>
          <span>
            <b>∅</b> empty language
          </span>
        </div>
      </form>

      {result && (
        <div
          className={`regex-result is-${result.status}`}
          role="status"
          aria-live="polite"
        >
          {result.status === "equivalent" && (
            <>
              <div className="regex-result-heading">
                <span className="regex-result-icon">✓</span>
                <strong>Equivalent</strong>
              </div>
              <p>
                The regular expression and the submitted automaton accept
                exactly the same set of strings over the automaton's input
                alphabet.
              </p>
            </>
          )}
          {result.status === "different" && (
            <>
              <div className="regex-result-heading">
                <span className="regex-result-icon">≠</span>
                <strong>Not equivalent</strong>
              </div>
              <p>
                A distinguishing string was found:{" "}
                <code className="regex-witness">
                  {formatWitness(result.witness)}
                </code>
              </p>
              <div className="regex-comparison">
                <span>
                  Automaton:{" "}
                  <b>{result.automatonAccepts ? "accepts" : "rejects"}</b>
                </span>
                <span>
                  Regular expression:{" "}
                  <b>{result.expressionAccepts ? "accepts" : "rejects"}</b>
                </span>
              </div>
            </>
          )}
          {result.status === "limit" && (
            <>
              <div className="regex-result-heading">
                <span className="regex-result-icon">!</span>
                <strong>Verification limit reached</strong>
              </div>
              <p>
                The verifier explored{" "}
                {result.exploredProductStates.toLocaleString()} product states
                and reached its safety limit of {result.limit.toLocaleString()}.
              </p>
            </>
          )}
          {result.status === "invalid" && (
            <>
              <div className="regex-result-heading">
                <span className="regex-result-icon">!</span>
                <strong>Cannot verify this expression</strong>
              </div>
              <p>{result.message}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
