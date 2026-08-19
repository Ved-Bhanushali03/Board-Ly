import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const Dashboard = () => {
  const { user, logout } = useAuth();

  return (
    <div className="canvas-bg" style={{ alignItems: "flex-start", padding: "40px 20px" }}>
      <div
        style={{
          width: "100%",
          maxWidth: "960px",
          margin: "0 auto",
          zIndex: 1,
        }}
      >
        {/* Top Navigation Bar */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "rgba(31, 31, 32, 0.85)",
            backdropFilter: "blur(24px)",
            border: "1px solid rgba(70, 69, 84, 0.6)",
            borderRadius: "var(--radius-xl)",
            padding: "16px 24px",
            marginBottom: "32px",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                background: "linear-gradient(135deg, var(--color-electric-indigo), #3b82f6)",
                borderRadius: "var(--radius-md)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "var(--glow-indigo)",
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2">
                <rect width="18" height="18" x="3" y="3" rx="2" />
                <path d="M3 9h18" />
                <path d="M9 21V9" />
              </svg>
            </div>
            <span
              style={{
                fontFamily: "var(--font-headline)",
                fontSize: "20px",
                fontWeight: "700",
                color: "var(--color-on-surface)",
              }}
            >
              Board<span style={{ color: "var(--color-primary)" }}>ly</span>
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            {/* User Avatar & Name */}
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "38px",
                  height: "38px",
                  borderRadius: "50%",
                  backgroundColor: user?.avatarColor || "var(--color-electric-indigo)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "var(--font-headline)",
                  fontWeight: "700",
                  fontSize: "14px",
                  color: "#ffffff",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.4)",
                }}
              >
                {user?.name ? user.name.substring(0, 2).toUpperCase() : "U"}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontFamily: "var(--font-headline)",
                    fontSize: "14px",
                    fontWeight: "600",
                    color: "var(--color-on-surface)",
                  }}
                >
                  {user?.name || "Collaborator"}
                </span>
                <span style={{ fontSize: "12px", color: "var(--color-outline)" }}>
                  {user?.email || "user@boardly.io"}
                </span>
              </div>
            </div>

            {/* Sign out button */}
            <button
              onClick={logout}
              style={{
                background: "transparent",
                border: "1px solid var(--color-outline-variant)",
                borderRadius: "var(--radius-default)",
                color: "var(--color-on-surface-variant)",
                padding: "8px 14px",
                fontSize: "13px",
                fontFamily: "var(--font-headline)",
                fontWeight: "600",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseOver={(e) => {
                e.currentTarget.style.backgroundColor = "var(--color-surface-container-high)";
                e.currentTarget.style.color = "var(--color-error)";
                e.currentTarget.style.borderColor = "rgba(255, 180, 171, 0.4)";
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.backgroundColor = "transparent";
                e.currentTarget.style.color = "var(--color-on-surface-variant)";
                e.currentTarget.style.borderColor = "var(--color-outline-variant)";
              }}
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Hero Welcome banner */}
        <section
          style={{
            background: "rgba(31, 31, 32, 0.85)",
            backdropFilter: "blur(24px)",
            border: "1px solid rgba(70, 69, 84, 0.6)",
            borderRadius: "var(--radius-xl)",
            padding: "36px 32px",
            marginBottom: "32px",
            boxShadow: "var(--shadow-card)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: "-50px",
              right: "-50px",
              width: "200px",
              height: "200px",
              background: "radial-gradient(circle, rgba(99, 102, 241, 0.2), transparent 70%)",
              pointerEvents: "none",
            }}
          />
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              backgroundColor: "rgba(0, 136, 93, 0.2)",
              border: "1px solid rgba(78, 222, 163, 0.3)",
              color: "var(--color-tertiary)",
              padding: "4px 12px",
              borderRadius: "var(--radius-full)",
              fontSize: "12px",
              fontWeight: "600",
              marginBottom: "16px",
            }}
          >
            <span
              style={{
                width: "6px",
                height: "6px",
                borderRadius: "50%",
                backgroundColor: "var(--color-minty-sage)",
              }}
            />
            <span>Authenticated with JWT Token</span>
          </div>

          <h1
            style={{
              fontFamily: "var(--font-headline)",
              fontSize: "32px",
              fontWeight: "700",
              letterSpacing: "-0.02em",
              color: "var(--color-on-surface)",
              marginBottom: "10px",
            }}
          >
            Welcome back, {user?.name?.split(" ")[0] || "Creator"}! 👋
          </h1>
          <p
            style={{
              fontSize: "15px",
              lineHeight: "24px",
              color: "var(--color-on-surface-variant)",
              maxWidth: "600px",
            }}
          >
            Your Boardly workspace is ready. You are securely logged in with JWT
            authentication. You can create a whiteboard or join an existing session with a room code.
          </p>

          <div style={{ display: "flex", gap: "12px", marginTop: "24px", flexWrap: "wrap" }}>
            <button
              style={{
                padding: "12px 20px",
                backgroundColor: "var(--color-electric-indigo)",
                color: "#ffffff",
                border: "none",
                borderRadius: "var(--radius-default)",
                fontFamily: "var(--font-headline)",
                fontSize: "14px",
                fontWeight: "600",
                cursor: "pointer",
                boxShadow: "var(--glow-indigo)",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Create New Board (FR-01)</span>
            </button>

            <button
              style={{
                padding: "12px 20px",
                backgroundColor: "transparent",
                color: "var(--color-on-surface)",
                border: "1px solid var(--color-outline-variant)",
                borderRadius: "var(--radius-default)",
                fontFamily: "var(--font-headline)",
                fontSize: "14px",
                fontWeight: "600",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              <span>Join with Room Code (FR-02)</span>
            </button>
          </div>
        </section>

        {/* Feature Cards Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "20px" }}>
          <div
            style={{
              background: "rgba(31, 31, 32, 0.7)",
              border: "1px solid rgba(70, 69, 84, 0.5)",
              borderRadius: "var(--radius-lg)",
              padding: "24px",
            }}
          >
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                backgroundColor: "rgba(99, 102, 241, 0.15)",
                color: "var(--color-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
              }}
            >
              🎨
            </div>
            <h3
              style={{
                fontFamily: "var(--font-headline)",
                fontSize: "16px",
                fontWeight: "600",
                color: "var(--color-on-surface)",
                marginBottom: "8px",
              }}
            >
              Real-Time Canvas
            </h3>
            <p style={{ fontSize: "13px", lineHeight: "20px", color: "var(--color-on-surface-variant)" }}>
              HTML5 Canvas with freehand drawing, geometric shapes, sticky notes, and live WebSockets sync.
            </p>
          </div>

          <div
            style={{
              background: "rgba(31, 31, 32, 0.7)",
              border: "1px solid rgba(70, 69, 84, 0.5)",
              borderRadius: "var(--radius-lg)",
              padding: "24px",
            }}
          >
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                backgroundColor: "rgba(244, 63, 94, 0.15)",
                color: "var(--color-soft-coral)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
              }}
            >
              📌
            </div>
            <h3
              style={{
                fontFamily: "var(--font-headline)",
                fontSize: "16px",
                fontWeight: "600",
                color: "var(--color-on-surface)",
                marginBottom: "8px",
              }}
            >
              Sticky Notes & Presence
            </h3>
            <p style={{ fontSize: "13px", lineHeight: "20px", color: "var(--color-on-surface-variant)" }}>
              Add color-coded sticky notes, live multiplayer cursors with collaborator names and avatars.
            </p>
          </div>

          <div
            style={{
              background: "rgba(31, 31, 32, 0.7)",
              border: "1px solid rgba(70, 69, 84, 0.5)",
              borderRadius: "var(--radius-lg)",
              padding: "24px",
            }}
          >
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "8px",
                backgroundColor: "rgba(78, 222, 163, 0.15)",
                color: "var(--color-tertiary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
              }}
            >
              🔒
            </div>
            <h3
              style={{
                fontFamily: "var(--font-headline)",
                fontSize: "16px",
                fontWeight: "600",
                color: "var(--color-on-surface)",
                marginBottom: "8px",
              }}
            >
              Secure Persistence
            </h3>
            <p style={{ fontSize: "13px", lineHeight: "20px", color: "var(--color-on-surface-variant)" }}>
              State automatically saved in MongoDB with room-level permissions (editor vs. view-only).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
