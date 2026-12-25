// App.jsx
import { useState, useEffect, useRef } from "react";

const EXPLANATION_LEVELS = ["ELI1", "ELI5", "ELI10", "ELI15"];
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

function App() {
  const [question, setQuestion] = useState("");
  const [level, setLevel] = useState("ELI5");
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [copiedMessageIndex, setCopiedMessageIndex] = useState(null);
  const [regeneratingIndex, setRegeneratingIndex] = useState(null);
  const [editingUserIndex, setEditingUserIndex] = useState(null);
  const [editingUserText, setEditingUserText] = useState("");
  const [levelPickerIndex, setLevelPickerIndex] = useState(null);
  const scrollRef = useRef(null);
  const composerRef = useRef(null);

  useEffect(() => {
    document.title = "ELI-Shiru";
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading, regeneratingIndex]);

  useEffect(() => {
    const handleGlobalKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        composerRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      document.removeEventListener("keydown", handleGlobalKeyDown);
    };
  }, []);

  const fetchExplanation = async (questionText, levelValue) => {
    const res = await fetch(`${API_BASE_URL}/explain`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        question: questionText,
        level: levelValue,
      }),
    });

    if (!res.ok) {
      throw new Error(`Backend error: ${res.status}`);
    }

    const data = await res.json();
    return data.explanation || "No explanation returned.";
  };

  const submitQuestion = async (questionText, levelValue) => {
    if (!questionText.trim() || isLoading || regeneratingIndex !== null) {
      return;
    }

    const userMessage = {
      role: "user",
      text: questionText,
      level: levelValue,
    };

    setMessages((prev) => [...prev, userMessage]);
    setQuestion("");
    setIsLoading(true);

    try {
      const explanation = await fetchExplanation(questionText, levelValue);

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: explanation,
          level: levelValue,
          question: questionText,
        },
      ]);
    } catch (err) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            "Sorry, something went wrong talking to the backend. Check the console and that uvicorn is running.",
          level: levelValue,
          question: questionText,
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    await submitQuestion(question, level);
  };

  const handleCopyResponse = async (text, index) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageIndex(index);
      setTimeout(() => {
        setCopiedMessageIndex((current) => (current === index ? null : current));
      }, 1500);
    } catch (err) {
      console.error("Copy failed:", err);
    }
  };

  const handleRegenerate = async (assistantIndex) => {
    if (isLoading || regeneratingIndex !== null) {
      return;
    }

    const assistantMessage = messages[assistantIndex];
    if (!assistantMessage || assistantMessage.role !== "assistant") {
      return;
    }

    let relatedQuestion = assistantMessage.question;
    let relatedLevel = assistantMessage.level;

    if (!relatedQuestion) {
      for (let i = assistantIndex - 1; i >= 0; i -= 1) {
        if (messages[i].role === "user") {
          relatedQuestion = messages[i].text;
          relatedLevel = messages[i].level;
          break;
        }
      }
    }

    if (!relatedQuestion) {
      return;
    }

    setRegeneratingIndex(assistantIndex);

    try {
      const explanation = await fetchExplanation(relatedQuestion, relatedLevel);

      setMessages((prev) =>
        prev.map((msg, idx) =>
          idx === assistantIndex
            ? {
                ...msg,
                text: explanation,
                level: relatedLevel,
                question: relatedQuestion,
                isError: false,
              }
            : msg
        )
      );
    } catch (err) {
      console.error(err);
      setMessages((prev) =>
        prev.map((msg, idx) =>
          idx === assistantIndex
            ? {
                ...msg,
                text:
                  "Sorry, something went wrong talking to the backend. Check the console and that uvicorn is running.",
                isError: true,
              }
            : msg
        )
      );
    } finally {
      setRegeneratingIndex(null);
    }
  };

  const handleAnswerAtLevel = async (assistantIndex, newLevel) => {
    if (isLoading || regeneratingIndex !== null) {
      return;
    }

    const assistantMessage = messages[assistantIndex];
    if (!assistantMessage || assistantMessage.role !== "assistant") {
      return;
    }

    let relatedQuestion = assistantMessage.question;
    if (!relatedQuestion) {
      for (let i = assistantIndex - 1; i >= 0; i -= 1) {
        if (messages[i].role === "user") {
          relatedQuestion = messages[i].text;
          break;
        }
      }
    }

    if (!relatedQuestion) {
      return;
    }

    setLevelPickerIndex(null);
    await submitQuestion(relatedQuestion, newLevel);
  };

  const startEditingUserMessage = (index, text) => {
    setEditingUserIndex(index);
    setEditingUserText(text);
  };

  const cancelEditingUserMessage = () => {
    setEditingUserIndex(null);
    setEditingUserText("");
  };

  const resendEditedQuestion = async (originalLevel) => {
    if (!editingUserText.trim()) {
      return;
    }

    const textToSubmit = editingUserText.trim();
    cancelEditingUserMessage();
    await submitQuestion(textToSubmit, originalLevel);
  };

  const downloadFile = (content, fileName, mimeType) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const exportAsText = () => {
    const lines = [];
    lines.push("ELI-Shiru Conversation");
    lines.push("");
    messages.forEach((msg) => {
      const speaker = msg.role === "user" ? "You" : "ELI-Shiru";
      lines.push(`${speaker} (${msg.level})`);
      lines.push(msg.text);
      lines.push("");
    });
    downloadFile(
      lines.join("\n"),
      `eli-shiru-conversation-${new Date().toISOString().slice(0, 10)}.txt`,
      "text/plain;charset=utf-8"
    );
  };

  const exportAsMarkdown = () => {
    const lines = [];
    lines.push("# ELI-Shiru Conversation");
    lines.push("");
    lines.push(`Exported: ${new Date().toLocaleString()}`);
    lines.push("");

    messages.forEach((msg) => {
      const speaker = msg.role === "user" ? "You" : "ELI-Shiru";
      lines.push(`## ${speaker} · ${msg.level}`);
      lines.push("");
      lines.push(msg.text);
      lines.push("");
    });

    downloadFile(
      lines.join("\n"),
      `eli-shiru-conversation-${new Date().toISOString().slice(0, 10)}.md`,
      "text/markdown;charset=utf-8"
    );
  };

  const iconButtonStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.4rem",
    padding: "0.42rem 0.7rem",
    borderRadius: "9999px",
    border: "1px solid rgba(255,255,255,0.12)",
    background: "rgba(255,255,255,0.05)",
    color: "rgba(226, 232, 240, 0.88)",
    fontSize: "0.78rem",
    fontWeight: 500,
    cursor: "pointer",
    backdropFilter: "blur(10px)",
    WebkitBackdropFilter: "blur(10px)",
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
    transition: "all 0.2s ease",
  };

  const composerDisabled = isLoading || regeneratingIndex !== null;

  return (
    <div
      style={{
        height: "100vh",
        width: "100%",
        position: "relative",
        overflow: "hidden",
        background:
          "linear-gradient(135deg, #0a0f1f 0%, #05070f 50%, #0a0f1f 100%)",
        color: "#f1f5f9",
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', system-ui, sans-serif",
        display: "flex",
        justifyContent: "center",
        alignItems: "stretch",
        boxSizing: "border-box",
      }}
    >
      <style>{`
        @keyframes float1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(4vw, 6vh) scale(1.08); }
        }
        @keyframes float2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-4vw, -5vh) scale(1.08); }
        }
        @keyframes shimmer {
          0% { background-position: 0% 50%; }
          100% { background-position: 200% 50%; }
        }
        @keyframes typingBounce {
          0%, 80%, 100% {
            transform: scale(0.7);
            opacity: 0.4;
          }
          40% {
            transform: scale(1);
            opacity: 1;
          }
        }
        * {
          box-sizing: border-box;
        }
        html, body, #root {
          margin: 0;
          width: 100%;
          height: 100%;
          overflow: hidden;
        }
        ::placeholder {
          color: rgba(203, 213, 225, 0.5);
        }
        ::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        ::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.14);
          border-radius: 999px;
        }
      `}</style>

      <div
        style={{
          position: "fixed",
          inset: 0,
          pointerEvents: "none",
          overflow: "hidden",
          zIndex: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            top: "-10%",
            left: "-8%",
            width: "42vw",
            height: "42vw",
            borderRadius: "50%",
            background: "rgba(56, 189, 248, 0.30)",
            filter: "blur(110px)",
            animation: "float1 18s ease-in-out infinite",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-12%",
            right: "-8%",
            width: "42vw",
            height: "42vw",
            borderRadius: "50%",
            background: "rgba(139, 92, 246, 0.30)",
            filter: "blur(110px)",
            animation: "float2 18s ease-in-out infinite",
          }}
        />
      </div>

      <div
        style={{
          width: "100%",
          height: "100vh",
          padding: "clamp(1rem, 2vw, 2rem)",
          display: "flex",
          flexDirection: "column",
          gap: "1rem",
          zIndex: 1,
          position: "relative",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <header
          style={{
            textAlign: "center",
            flexShrink: 0,
            position: "relative",
          }}
        >
          <h1
            style={{
              fontSize: "clamp(1.9rem, 4vw, 2.8rem)",
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.3,
              padding: "0.15em 0",
              margin: "0 0 0.25rem 0",
              display: "inline-block",
              backgroundImage:
                "linear-gradient(120deg, #ffffff 0%, #93c5fd 25%, #c4b5fd 50%, #38bdf8 75%, #ffffff 100%)",
              backgroundSize: "200% auto",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              backgroundClip: "text",
              animation: "shimmer 6s linear infinite",
              filter: "drop-shadow(0 0 25px rgba(56, 189, 248, 0.28))",
            }}
          >
            ELI-Shiru
          </h1>
          <p
            style={{
              fontSize: "0.95rem",
              color: "rgba(226, 232, 240, 0.64)",
              fontWeight: 400,
              margin: 0,
            }}
          >
            Ask, follow up, and adjust the depth anytime.
          </p>

          <div
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              display: "flex",
              gap: "0.5rem",
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            <button type="button" onClick={exportAsText} style={iconButtonStyle}>
              Export .txt
            </button>
            <button type="button" onClick={exportAsMarkdown} style={iconButtonStyle}>
              Export .md
            </button>
          </div>
        </header>

        <section
          style={{
            flex: 1,
            minHeight: 0,
            width: "100%",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            borderRadius: "2rem",
            background:
              "linear-gradient(135deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.02) 100%)",
            backdropFilter: "blur(40px) saturate(200%)",
            WebkitBackdropFilter: "blur(40px) saturate(200%)",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            boxShadow:
              "0 8px 40px rgba(0, 0, 0, 0.4), 0 1.5px 0 rgba(255,255,255,0.2) inset",
            overflow: "hidden",
          }}
        >
          <div
            ref={scrollRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              overflowX: "hidden",
              padding: "1.5rem",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            {messages.length === 0 && !isLoading && (
              <div
                style={{
                  margin: "auto",
                  color: "rgba(148, 163, 184, 0.6)",
                  fontSize: "0.95rem",
                  textAlign: "center",
                }}
              >
                Your conversation will appear here.
              </div>
            )}

            {messages.map((msg, idx) => {
              const isAssistant = msg.role === "assistant";
              const isUser = msg.role === "user";
              const isRegeneratingThis = regeneratingIndex === idx;
              const isEditingThisUser = editingUserIndex === idx;

              return (
                <div
                  key={idx}
                  style={{
                    alignSelf: isUser ? "flex-end" : "flex-start",
                    maxWidth: "78%",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.25rem",
                    minWidth: 0,
                  }}
                >
                  {isUser && isEditingThisUser ? (
                    <div
                      style={{
                        padding: "0.9rem",
                        borderRadius: "1.25rem",
                        background:
                          "linear-gradient(135deg, rgba(56,189,248,0.22), rgba(139,92,246,0.22))",
                        border: "1px solid rgba(56, 189, 248, 0.3)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.7rem",
                      }}
                    >
                      <textarea
                        value={editingUserText}
                        onChange={(e) => setEditingUserText(e.target.value)}
                        rows={3}
                        style={{
                          width: "100%",
                          padding: "0.9rem",
                          borderRadius: "0.95rem",
                          border: "1px solid rgba(255,255,255,0.18)",
                          background: "rgba(2, 6, 23, 0.5)",
                          color: "#f8fafc",
                          resize: "vertical",
                          fontSize: "0.95rem",
                          outline: "none",
                          fontFamily: "inherit",
                        }}
                      />
                      <div
                        style={{
                          display: "flex",
                          gap: "0.5rem",
                          justifyContent: "flex-end",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          type="button"
                          onClick={cancelEditingUserMessage}
                          style={iconButtonStyle}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => resendEditedQuestion(msg.level)}
                          style={{
                            ...iconButtonStyle,
                            background:
                              "linear-gradient(135deg, rgba(56,189,248,0.28), rgba(129,140,248,0.28))",
                          }}
                        >
                          Resend
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "0.9rem 1.1rem",
                        borderRadius: "1.25rem",
                        borderBottomRightRadius: isUser ? "0.35rem" : "1.25rem",
                        borderBottomLeftRadius: isAssistant ? "0.35rem" : "1.25rem",
                        background: isUser
                          ? "linear-gradient(135deg, rgba(56,189,248,0.34), rgba(139,92,246,0.34))"
                          : msg.isError
                          ? "rgba(239, 68, 68, 0.14)"
                          : "rgba(2, 6, 23, 0.42)",
                        border: isUser
                          ? "1px solid rgba(56, 189, 248, 0.38)"
                          : msg.isError
                          ? "1px solid rgba(239, 68, 68, 0.35)"
                          : "1px solid rgba(255, 255, 255, 0.10)",
                        backdropFilter: "blur(10px)",
                        WebkitBackdropFilter: "blur(10px)",
                        whiteSpace: "pre-wrap",
                        fontSize: "0.98rem",
                        lineHeight: 1.58,
                        color: "#f1f5f9",
                        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.07)",
                        wordBreak: "break-word",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {msg.text}
                    </div>
                  )}

                  <span
                    style={{
                      fontSize: "0.72rem",
                      color: "rgba(148, 163, 184, 0.55)",
                      alignSelf: isUser ? "flex-end" : "flex-start",
                      padding: "0 0.35rem",
                    }}
                  >
                    {isUser ? "You" : "ELI-Shiru"} · {msg.level}
                  </span>

                  {isUser && !isEditingThisUser && (
                    <div
                      style={{
                        display: "flex",
                        gap: "0.5rem",
                        flexWrap: "wrap",
                        padding: "0 0.25rem",
                        justifyContent: "flex-end",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => startEditingUserMessage(idx, msg.text)}
                        style={iconButtonStyle}
                      >
                        Edit & resend
                      </button>
                    </div>
                  )}

                  {isAssistant && (
                    <div
                      style={{
                        display: "flex",
                        gap: "0.5rem",
                        flexWrap: "wrap",
                        padding: "0 0.25rem",
                        marginTop: "0.15rem",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleRegenerate(idx)}
                        disabled={isLoading || regeneratingIndex !== null}
                        style={{
                          ...iconButtonStyle,
                          opacity:
                            isLoading || regeneratingIndex !== null ? 0.55 : 1,
                          cursor:
                            isLoading || regeneratingIndex !== null
                              ? "default"
                              : "pointer",
                        }}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M21 2v6h-6" />
                          <path d="M3 22v-6h6" />
                          <path d="M21 8a9 9 0 0 0-15.5-3.36L3 8" />
                          <path d="M3 16a9 9 0 0 0 15.5 3.36L21 16" />
                        </svg>
                        {isRegeneratingThis ? "Regenerating..." : "Regenerate"}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyResponse(msg.text, idx)}
                        style={iconButtonStyle}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                        {copiedMessageIndex === idx ? "Copied" : "Copy"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setLevelPickerIndex((current) =>
                            current === idx ? null : idx
                          )
                        }
                        style={iconButtonStyle}
                      >
                        Answer at another level
                      </button>
                    </div>
                  )}

                  {isAssistant && levelPickerIndex === idx && (
                    <div
                      style={{
                        display: "flex",
                        gap: "0.45rem",
                        flexWrap: "wrap",
                        padding: "0.3rem 0.25rem 0",
                      }}
                    >
                      {EXPLANATION_LEVELS.map((lvl) => (
                        <button
                          key={`${idx}-${lvl}`}
                          type="button"
                          onClick={() => handleAnswerAtLevel(idx, lvl)}
                          disabled={composerDisabled}
                          style={{
                            ...iconButtonStyle,
                            padding: "0.38rem 0.85rem",
                            opacity: composerDisabled ? 0.6 : 1,
                            cursor: composerDisabled ? "default" : "pointer",
                            background:
                              msg.level === lvl
                                ? "linear-gradient(135deg, rgba(56,189,248,0.28), rgba(139,92,246,0.28))"
                                : "rgba(255,255,255,0.05)",
                          }}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {isLoading && (
              <div
                style={{
                  alignSelf: "flex-start",
                  maxWidth: "60%",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.35rem",
                }}
              >
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    padding: "0.6rem 0.9rem",
                    borderRadius: "9999px",
                    background: "rgba(15, 23, 42, 0.85)",
                    border: "1px solid rgba(148, 163, 184, 0.5)",
                    backdropFilter: "blur(16px)",
                    WebkitBackdropFilter: "blur(16px)",
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor: "#94a3b8",
                      animation: "typingBounce 1.4s infinite ease-in-out",
                      animationDelay: "-0.32s",
                    }}
                  />
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor: "#94a3b8",
                      animation: "typingBounce 1.4s infinite ease-in-out",
                      animationDelay: "-0.16s",
                    }}
                  />
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "9999px",
                      backgroundColor: "#94a3b8",
                      animation: "typingBounce 1.4s infinite ease-in-out",
                    }}
                  />
                </div>
                <span
                  style={{
                    fontSize: "0.78rem",
                    color: "rgba(148, 163, 184, 0.85)",
                    paddingLeft: "0.25rem",
                  }}
                >
                  ELI-Shiru is thinking…
                </span>
              </div>
            )}
          </div>

          <div
            style={{
              flexShrink: 0,
              borderTop: "1px solid rgba(255, 255, 255, 0.16)",
              padding: "1rem 1.5rem 1.4rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.9rem",
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.03) 100%)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
            }}
          >
            <div
              style={{
                display: "flex",
                gap: "0.55rem",
                flexWrap: "wrap",
                alignItems: "center",
                minWidth: 0,
              }}
            >
              <span
                style={{
                  fontSize: "0.82rem",
                  color: "rgba(203, 213, 225, 0.78)",
                  marginRight: "0.2rem",
                }}
              >
                Level:
              </span>
              {EXPLANATION_LEVELS.map((lvl) => {
                const active = level === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    aria-pressed={active}
                    disabled={composerDisabled}
                    style={{
                      padding: "0.46rem 1rem",
                      borderRadius: "9999px",
                      border: active
                        ? "1px solid rgba(56, 189, 248, 0.9)"
                        : "1px solid rgba(255, 255, 255, 0.18)",
                      background: active
                        ? "linear-gradient(135deg, rgba(56,189,248,0.42), rgba(139,92,246,0.42))"
                        : "rgba(255, 255, 255, 0.08)",
                      backdropFilter: "blur(12px)",
                      WebkitBackdropFilter: "blur(12px)",
                      color: "#f1f5f9",
                      fontSize: "0.82rem",
                      fontWeight: 500,
                      cursor: composerDisabled ? "default" : "pointer",
                      transition: "all 0.25s ease",
                      boxShadow: active
                        ? "0 4px 14px rgba(56, 189, 248, 0.28), inset 0 1px 0 rgba(255,255,255,0.25)"
                        : "inset 0 1px 0 rgba(255,255,255,0.06)",
                      opacity: composerDisabled ? 0.6 : 1,
                    }}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleSubmit}
              style={{
                display: "flex",
                gap: "0.75rem",
                alignItems: "stretch",
                width: "100%",
                minWidth: 0,
              }}
            >
              <textarea
                ref={composerRef}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                rows={3}
                disabled={composerDisabled}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: "72px",
                  padding: "1rem",
                  borderRadius: "1rem",
                  border: "1px solid rgba(255, 255, 255, 0.22)",
                  background:
                    "linear-gradient(180deg, rgba(15, 23, 42, 0.88) 0%, rgba(2, 6, 23, 0.76) 100%)",
                  color: composerDisabled ? "#9ca3af" : "#f8fafc",
                  resize: "none",
                  fontSize: "0.96rem",
                  outline: "none",
                  fontFamily: "inherit",
                  boxShadow:
                    "inset 0 1px 0 rgba(255,255,255,0.06), 0 0 0 1px rgba(255,255,255,0.02)",
                  opacity: composerDisabled ? 0.7 : 1,
                  cursor: composerDisabled ? "default" : "text",
                }}
                placeholder={
                  composerDisabled
                    ? "ELI-Shiru is thinking…"
                    : "Ask a follow-up question…"
                }
              />
              <button
                type="submit"
                disabled={!question.trim() || composerDisabled}
                style={{
                  minWidth: "96px",
                  padding: "0.95rem 1.45rem",
                  borderRadius: "1rem",
                  border: "1px solid rgba(255,255,255,0.22)",
                  background: composerDisabled
                    ? "rgba(75, 85, 99, 0.58)"
                    : "linear-gradient(135deg, #38bdf8, #818cf8)",
                  color: composerDisabled ? "#cbd5e1" : "#020617",
                  fontWeight: 600,
                  fontSize: "0.95rem",
                  cursor:
                    !question.trim() || composerDisabled ? "default" : "pointer",
                  boxShadow: composerDisabled
                    ? "none"
                    : "0 6px 18px rgba(56, 189, 248, 0.38)",
                  opacity: !question.trim() ? 0.5 : 1,
                  flexShrink: 0,
                }}
              >
                {composerDisabled ? "…" : "Send"}
              </button>
            </form>

            <p
              style={{
                margin: 0,
                fontSize: "0.75rem",
                color: "rgba(148, 163, 184, 0.62)",
              }}
            >
              Shortcuts: Enter to send, Shift+Enter for newline, Cmd/Ctrl+K to focus the composer.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;