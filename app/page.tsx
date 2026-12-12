"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const features = [
  {
    number: "01",
    title: "Live AI teaching",
    text: "Talk naturally with a teacher that listens, thinks and responds in real time.",
    icon: "voice",
  },
  {
    number: "02",
    title: "See it, don't just hear it",
    text: "Tutaura can build colorful diagrams, equations and visual explanations while teaching.",
    icon: "board",
  },
  {
    number: "03",
    title: "A teacher that notices",
    text: "Camera-aware lessons can react to attention, pace and the way you are learning.",
    icon: "eye",
  },
  {
    number: "04",
    title: "Learn your way",
    text: "Ask questions, answer aloud or type when you need to. The lesson follows you.",
    icon: "spark",
  },
];

const steps = [
  {
    id: "01",
    title: "Start a class",
    text: "Open your classroom and meet your AI teacher.",
  },
  {
    id: "02",
    title: "Talk naturally",
    text: "Ask questions and answer just like a real conversation.",
  },
  {
    id: "03",
    title: "Watch it click",
    text: "Your teacher explains, draws and guides you through the idea.",
  },
];

function Icon({
  name,
  size = 20,
  stroke = 1.8,
}: {
  name: string;
  size?: number;
  stroke?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: stroke,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (name === "arrow") {
    return (
      <svg {...common}>
        <path d="M5 12h13" />
        <path d="m13 6 6 6-6 6" />
      </svg>
    );
  }

  if (name === "play") {
    return (
      <svg {...common}>
        <path d="m9 6 9 6-9 6V6Z" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (name === "voice") {
    return (
      <svg {...common}>
        <rect x="8" y="3" width="8" height="13" rx="4" />
        <path d="M5 11a7 7 0 0 0 14 0" />
        <path d="M12 18v3M9 21h6" />
      </svg>
    );
  }

  if (name === "board") {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8M12 17v4M7 9h5M7 12h3" />
        <path d="m15 8 3 3-3 3" />
      </svg>
    );
  }

  if (name === "eye") {
    return (
      <svg {...common}>
        <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.7" />
      </svg>
    );
  }

  if (name === "spark") {
    return (
      <svg {...common}>
        <path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Z" />
        <path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />
      </svg>
    );
  }

  if (name === "check") {
    return (
      <svg {...common}>
        <path d="m5 12 4 4L19 6" />
      </svg>
    );
  }

  if (name === "menu") {
    return (
      <svg {...common}>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}

function Logo() {
  return (
    <Link href="/" className="logo" aria-label="Tutaura home">
      <span className="logo-mark" aria-hidden="true">
        <span className="logo-orb orb-a" />
        <span className="logo-orb orb-b" />
        <span className="logo-core" />
      </span>

      <span className="logo-name">tutaura</span>
    </Link>
  );
}

function TeacherAvatar() {
  return (
    <div className="teacher-avatar">
      <div className="hair" />

      <div className="head">
        <div className="ear ear-left" />
        <div className="ear ear-right" />

        <div className="face">
          <span className="eye eye-left" />
          <span className="eye eye-right" />
          <span className="brow brow-left" />
          <span className="brow brow-right" />
          <span className="nose" />
          <span className="mouth" />
        </div>
      </div>

      <div className="neck" />

      <div className="body">
        <div className="shirt-line" />
      </div>
    </div>
  );
}

function WhiteboardMini() {
  return (
    <div className="mini-board">
      <div className="board-top">
        <span>PHOTOSYNTHESIS</span>
        <span className="live-dot" />
      </div>

      <svg
        viewBox="0 0 520 300"
        className="board-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="leaf" x1="0" x2="1">
            <stop offset="0" stopColor="#78e7a3" />
            <stop offset="1" stopColor="#36b7c9" />
          </linearGradient>

          <linearGradient id="sun" x1="0" x2="1">
            <stop offset="0" stopColor="#ffd86b" />
            <stop offset="1" stopColor="#ff9f68" />
          </linearGradient>
        </defs>

        <circle
          cx="82"
          cy="78"
          r="32"
          fill="url(#sun)"
          opacity=".95"
        />

        <g
          className="sun-rays"
          stroke="#ffd86b"
          strokeWidth="4"
          strokeLinecap="round"
        >
          <path d="M82 31v-13M82 125v13M35 78H22M142 78h-13M49 45 39 35M115 111l10 10M115 45l10-10M49 111l-10 10" />
        </g>

        <path
          d="M252 245C214 204 205 159 224 123c15-29 47-48 76-39 29 8 43 38 31 68-12 29-43 45-79 47"
          fill="url(#leaf)"
          opacity=".92"
          className="leaf-shape"
        />

        <path
          d="M255 241C267 194 284 150 307 101"
          stroke="#d8ffe5"
          strokeWidth="5"
          fill="none"
        />

        <path
          d="M276 189c-19-17-34-29-52-35M286 160c20-18 34-30 53-37M267 211c-18-4-32-8-48-19"
          stroke="#d8ffe5"
          strokeWidth="4"
          fill="none"
        />

        <path
          d="M127 78C168 78 189 91 213 114"
          stroke="#ffd86b"
          strokeWidth="4"
          fill="none"
          strokeDasharray="8 8"
        />

        <path
          d="M338 110C384 104 414 93 448 74"
          stroke="#76d8ff"
          strokeWidth="4"
          fill="none"
          strokeDasharray="8 8"
        />

        <text
          x="38"
          y="165"
          fill="#ffe6a0"
          fontSize="16"
          fontWeight="700"
        >
          SUNLIGHT
        </text>

        <text
          x="364"
          y="58"
          fill="#8de4ff"
          fontSize="16"
          fontWeight="700"
        >
          CO₂
        </text>

        <text
          x="340"
          y="138"
          fill="#a8ffd0"
          fontSize="15"
          fontWeight="700"
        >
          O₂
        </text>

        <path
          d="M342 160h130"
          stroke="#8e98ad"
          strokeWidth="2"
        />

        <text
          x="342"
          y="185"
          fill="#f4f7fb"
          fontSize="16"
          fontWeight="700"
        >
          6CO₂ + 6H₂O
        </text>

        <text
          x="342"
          y="213"
          fill="#aab3c6"
          fontSize="14"
        >
          → glucose + oxygen
        </text>
      </svg>
    </div>
  );
}

function ClassroomPreview() {
  const [pulse, setPulse] = useState(true);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPulse((v) => !v);
    }, 1800);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="classroom-preview">
      <div className="preview-glow glow-one" />
      <div className="preview-glow glow-two" />

      <div className="preview-window">
        <div className="preview-bar">
          <div className="preview-dots">
            <span />
            <span />
            <span />
          </div>

          <div className="preview-title">
            <span className="preview-status" />
            Tutaura classroom
          </div>

          <div className="preview-time">12:48</div>
        </div>

        <div className="preview-content">
          <div className="preview-teacher-panel">
            <div className="panel-label">AI TEACHER</div>

            <div className={`teacher-talk ${pulse ? "talking" : ""}`}>
              <TeacherAvatar />
            </div>

            <div className="teacher-caption">
              <strong>Your teacher</strong>
              <span>Explaining live</span>
            </div>

            <div className="teacher-wave">
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>

          <div className="preview-board-panel">
            <WhiteboardMini />

            <div className="board-caption">
              <span className="caption-dot" />
              Drawing the idea as she explains
            </div>
          </div>
        </div>

        <div className="preview-footer">
          <div className="mic-pill">
            <span className="mic-icon">●</span>
            Listening
          </div>

          <div className="preview-actions">
            <span>Ask a question</span>

            <Link href={isLoggedIn ? "/teacher" : "/login"} aria-label="Start lesson preview">
              <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
      </div>

      <div className="floating-note note-one">
        <span className="note-icon">
          <Icon name="voice" size={15} />
        </span>

        <span>
          <b>Natural conversation</b>
          <small>Speak, don't type</small>
        </span>
      </div>

      <div className="floating-note note-two">
        <span className="note-icon green">
          <Icon name="board" size={15} />
        </span>

        <span>
          <b>Visual explanation</b>
          <small>Draws while teaching</small>
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const supabase = createClient();

  useEffect(() => {
    let mounted = true;

    async function loadUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!mounted) return;

      setUserEmail(user?.email ?? null);
      setAuthLoading(false);
    }

    loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;

      setUserEmail(session?.user?.email ?? null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 20);
    };

    onScroll();

    window.addEventListener("scroll", onScroll, {
      passive: true,
    });

    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  async function handleLogout() {
    setAuthLoading(true);

    const { error } = await supabase.auth.signOut({
      scope: "local",
    });

    if (error) {
      console.error("Logout failed:", error);
    }

    setUserEmail(null);
    setAuthLoading(false);
    setMenuOpen(false);

    window.location.href = "/";
  }

  const isLoggedIn = Boolean(userEmail);

  const accountLabel = userEmail
    ? userEmail.length > 25
      ? `${userEmail.slice(0, 22)}...`
      : userEmail
    : "";

  return (
    <main className="site">
      <style jsx global>{`
        :root {
          color-scheme: dark;
        }

        * {
          box-sizing: border-box;
        }

        html {
          scroll-behavior: smooth;
        }

        body {
          margin: 0;
          background: #080a0d;
          color: #f7f8fb;
          font-family:
            Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
            "Segoe UI", sans-serif;
          overflow-x: hidden;
        }

        a {
          color: inherit;
          text-decoration: none;
        }

        button {
          font: inherit;
        }

        .site {
          min-height: 100vh;
          background:
            radial-gradient(
              circle at 76% 5%,
              rgba(116, 93, 255, 0.14),
              transparent 28rem
            ),
            radial-gradient(
              circle at 14% 28%,
              rgba(55, 198, 177, 0.08),
              transparent 26rem
            ),
            #080a0d;
        }

        .nav-wrap {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 50;
          padding: 16px 24px;
          transition: 0.35s ease;
        }

        .nav-wrap.scrolled {
          padding-top: 10px;
        }

        .nav {
          max-width: 1240px;
          margin: 0 auto;
          min-height: 62px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 9px 0 18px;
          border: 1px solid rgba(255, 255, 255, 0.075);
          border-radius: 18px;
          background: rgba(10, 12, 16, 0.72);
          backdrop-filter: blur(18px);
          box-shadow: 0 14px 50px rgba(0, 0, 0, 0.24);
        }

        .logo {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          font-size: 21px;
          font-weight: 760;
          letter-spacing: -0.055em;
        }

        .logo-mark {
          width: 28px;
          height: 28px;
          position: relative;
          display: inline-block;
          transform: rotate(-16deg);
        }

        .logo-orb,
        .logo-core {
          position: absolute;
          border-radius: 50%;
        }

        .logo-orb {
          width: 17px;
          height: 17px;
          filter: blur(0.1px);
        }

        .orb-a {
          left: 1px;
          top: 5px;
          background: #8c79ff;
        }

        .orb-b {
          right: 1px;
          top: 5px;
          background: #48d5bc;
          mix-blend-mode: screen;
        }

        .logo-core {
          width: 9px;
          height: 9px;
          left: 10px;
          top: 9px;
          background: #fff;
          box-shadow: 0 0 14px rgba(255, 255, 255, 0.85);
        }

        .nav-links {
          display: flex;
          align-items: center;
          gap: 31px;
          margin-left: 50px;
        }

        .nav-links a {
          color: #aeb4c2;
          font-size: 13px;
          font-weight: 560;
          transition: color 0.2s ease;
        }

        .nav-links a:hover {
          color: #fff;
        }

        .nav-actions {
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .login {
          color: #c6cad4;
          font-size: 13px;
          padding: 11px 14px;
          max-width: 220px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .account-pill {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          max-width: 230px;
          padding: 9px 12px;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.035);
          color: #aeb5c2;
          font-size: 11px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .account-dot {
          width: 7px;
          height: 7px;
          flex: 0 0 7px;
          border-radius: 50%;
          background: #59ddb3;
          box-shadow: 0 0 12px rgba(89, 221, 179, 0.8);
        }

        .logout {
          min-height: 40px;
          padding: 0 15px;
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.035);
          color: #c8ccd5;
          font-size: 12px;
          font-weight: 650;
          cursor: pointer;
          transition:
            background 0.2s ease,
            border-color 0.2s ease,
            transform 0.2s ease;
        }

        .logout:hover {
          background: rgba(255, 255, 255, 0.07);
          border-color: rgba(255, 255, 255, 0.15);
          transform: translateY(-1px);
        }

        .nav-cta,
        .hero-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          border-radius: 12px;
          font-weight: 700;
          background: #f4f5f7;
          color: #080a0d;
          box-shadow: 0 8px 28px rgba(255, 255, 255, 0.09);
          transition:
            transform 0.22s ease,
            box-shadow 0.22s ease;
        }

        .nav-cta {
          min-height: 40px;
          padding: 0 17px;
          font-size: 12px;
        }

        .nav-cta:hover,
        .hero-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 13px 34px rgba(255, 255, 255, 0.16);
        }

        .menu-button {
          display: none;
          width: 42px;
          height: 42px;
          align-items: center;
          justify-content: center;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.04);
          color: #fff;
          border-radius: 12px;
          cursor: pointer;
        }

        .mobile-menu {
          display: none;
        }

        .mobile-account {
          padding: 13px 14px;
          margin: 2px 0 4px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.035);
          color: #aeb5c1;
          font-size: 11px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .mobile-logout {
          color: #ff9d9d !important;
        }

        .hero {
          position: relative;
          max-width: 1240px;
          margin: 0 auto;
          min-height: 890px;
          padding: 170px 24px 95px;
          display: grid;
          grid-template-columns: minmax(0, 0.86fr) minmax(540px, 1.14fr);
          align-items: center;
          gap: 38px;
        }

        .hero::before {
          content: "";
          position: absolute;
          width: 620px;
          height: 620px;
          right: 40px;
          top: 140px;
          border-radius: 50%;
          background: radial-gradient(
            circle,
            rgba(123, 102, 255, 0.15),
            transparent 66%
          );
          filter: blur(12px);
          pointer-events: none;
          animation: breathe 7s ease-in-out infinite;
        }

        .hero-copy {
          position: relative;
          z-index: 2;
          padding-bottom: 34px;
        }

        .eyebrow {
          width: fit-content;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 7px 11px 7px 8px;
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.035);
          color: #aeb6c6;
          font-size: 11px;
          font-weight: 650;
          letter-spacing: 0.02em;
          animation: rise 0.7s both;
        }

        .eyebrow-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #57dfb5;
          box-shadow: 0 0 14px rgba(87, 223, 181, 0.8);
        }

        .hero h1 {
          margin: 23px 0 21px;
          max-width: 660px;
          font-size: clamp(55px, 6vw, 82px);
          line-height: 0.97;
          letter-spacing: -0.067em;
          font-weight: 760;
          animation: rise 0.8s 0.08s both;
        }

        .hero h1 .muted {
          color: #858b98;
        }

        .hero-description {
          max-width: 555px;
          color: #a8afbd;
          font-size: 17px;
          line-height: 1.65;
          margin: 0 0 29px;
          animation: rise 0.8s 0.16s both;
        }

        .hero-buttons {
          display: flex;
          align-items: center;
          gap: 12px;
          animation: rise 0.8s 0.24s both;
        }

        .hero-primary {
          min-height: 51px;
          padding: 0 20px 0 22px;
          font-size: 13px;
        }

        .hero-secondary {
          min-height: 51px;
          padding: 0 18px;
          display: inline-flex;
          align-items: center;
          gap: 9px;
          color: #d1d5dd;
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.025);
          font-size: 13px;
          font-weight: 650;
          transition:
            background 0.2s ease,
            border-color 0.2s ease;
        }

        .hero-secondary:hover {
          background: rgba(255, 255, 255, 0.06);
          border-color: rgba(255, 255, 255, 0.16);
        }

        .play-circle {
          width: 23px;
          height: 23px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.1);
        }

        .hero-proof {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-top: 29px;
          color: #737b8b;
          font-size: 11px;
          animation: rise 0.8s 0.32s both;
        }

        .proof-line {
          width: 30px;
          height: 1px;
          background: rgba(255, 255, 255, 0.16);
        }

        .classroom-preview {
          position: relative;
          min-height: 610px;
          display: grid;
          place-items: center;
          animation: heroFloat 8s ease-in-out infinite;
        }

        .preview-window {
          position: relative;
          width: min(100%, 650px);
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.11);
          border-radius: 24px;
          background: rgba(13, 16, 21, 0.94);
          box-shadow:
            0 40px 100px rgba(0, 0, 0, 0.5),
            0 0 80px rgba(110, 88, 255, 0.08);
          transform: perspective(1300px) rotateY(-4deg) rotateX(2deg);
        }

        .preview-window::after {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: linear-gradient(
            120deg,
            rgba(255, 255, 255, 0.05),
            transparent 30%,
            transparent 70%,
            rgba(123, 102, 255, 0.05)
          );
        }

        .preview-bar {
          height: 49px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 17px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.065);
          color: #7f8797;
          font-size: 10px;
        }

        .preview-dots {
          display: flex;
          gap: 5px;
        }

        .preview-dots span {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #4a505c;
        }

        .preview-title {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #aeb5c1;
          font-weight: 650;
        }

        .preview-status {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #56dcb1;
          box-shadow: 0 0 10px rgba(86, 220, 177, 0.8);
        }

        .preview-content {
          padding: 15px;
          display: grid;
          grid-template-columns: 40% 60%;
          min-height: 450px;
          gap: 11px;
        }

        .preview-teacher-panel,
        .preview-board-panel {
          min-width: 0;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.07);
          border-radius: 17px;
          background: #10131a;
        }

        .preview-teacher-panel {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background:
            radial-gradient(
              circle at 50% 34%,
              rgba(126, 106, 255, 0.2),
              transparent 35%
            ),
            linear-gradient(145deg, #151927, #0c1016);
        }

        .panel-label {
          position: absolute;
          top: 13px;
          left: 13px;
          color: #8e97a9;
          font-size: 8px;
          letter-spacing: 0.13em;
          font-weight: 750;
        }

        .teacher-talk {
          width: 180px;
          height: 240px;
          display: grid;
          place-items: end center;
          overflow: hidden;
          position: relative;
          transition: transform 0.45s ease;
        }

        .teacher-talk.talking {
          transform: translateY(-3px);
        }

        .teacher-avatar {
          position: relative;
          width: 160px;
          height: 230px;
        }

        .teacher-avatar .hair {
          position: absolute;
          width: 100px;
          height: 112px;
          left: 30px;
          top: 13px;
          border-radius: 53% 47% 45% 50%;
          background: linear-gradient(145deg, #2a2024, #11141b 75%);
          transform: rotate(-2deg);
          z-index: 1;
        }

        .teacher-avatar .head {
          position: absolute;
          width: 75px;
          height: 88px;
          left: 43px;
          top: 35px;
          z-index: 2;
        }

        .face {
          position: absolute;
          inset: 0;
          border-radius: 48% 48% 44% 44%;
          background: linear-gradient(150deg, #f0c4a7, #c98972);
          box-shadow: inset -5px -8px 15px rgba(95, 43, 35, 0.11);
        }

        .ear {
          position: absolute;
          top: 35px;
          width: 13px;
          height: 22px;
          border-radius: 50%;
          background: #d99a82;
          z-index: -1;
        }

        .ear-left {
          left: -6px;
        }

        .ear-right {
          right: -6px;
        }

        .eye {
          position: absolute;
          top: 39px;
          width: 6px;
          height: 5px;
          border-radius: 50%;
          background: #2c2021;
        }

        .eye-left {
          left: 20px;
        }

        .eye-right {
          right: 20px;
        }

        .brow {
          position: absolute;
          top: 31px;
          width: 15px;
          height: 2px;
          border-radius: 5px;
          background: #5b3831;
        }

        .brow-left {
          left: 15px;
          transform: rotate(5deg);
        }

        .brow-right {
          right: 15px;
          transform: rotate(-5deg);
        }

        .nose {
          position: absolute;
          width: 5px;
          height: 11px;
          left: 35px;
          top: 46px;
          border-right: 1px solid rgba(113, 62, 54, 0.35);
          border-bottom: 1px solid rgba(113, 62, 54, 0.35);
          transform: rotate(15deg);
        }

        .mouth {
          position: absolute;
          left: 29px;
          top: 65px;
          width: 17px;
          height: 6px;
          border-bottom: 2px solid #8c4e50;
          border-radius: 0 0 50% 50%;
          transition: 0.35s ease;
        }

        .talking .mouth {
          height: 10px;
          background: #7d4348;
          border-radius: 50%;
        }

        .neck {
          position: absolute;
          width: 25px;
          height: 33px;
          left: 67px;
          top: 111px;
          background: #d08e78;
          z-index: 1;
        }

        .body {
          position: absolute;
          width: 122px;
          height: 92px;
          left: 19px;
          top: 132px;
          border-radius: 48px 48px 13px 13px;
          background: linear-gradient(145deg, #786ef2, #3f3a9b);
          overflow: hidden;
        }

        .shirt-line {
          width: 70px;
          height: 60px;
          border: 2px solid rgba(255, 255, 255, 0.15);
          border-top: 0;
          margin: 0 auto;
          transform: rotate(180deg);
          border-radius: 50%;
        }

        .teacher-caption {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 3px;
          margin-top: -4px;
        }

        .teacher-caption strong {
          font-size: 11px;
        }

        .teacher-caption span {
          color: #747d8d;
          font-size: 8px;
        }

        .teacher-wave {
          display: flex;
          align-items: center;
          gap: 3px;
          height: 18px;
          margin-top: 10px;
        }

        .teacher-wave i {
          display: block;
          width: 2px;
          height: 7px;
          border-radius: 2px;
          background: #8173ff;
          animation: wave 1s ease-in-out infinite;
        }

        .teacher-wave i:nth-child(2) {
          animation-delay: -0.8s;
          height: 12px;
        }

        .teacher-wave i:nth-child(3) {
          animation-delay: -0.6s;
          height: 16px;
        }

        .teacher-wave i:nth-child(4) {
          animation-delay: -0.4s;
          height: 9px;
        }

        .teacher-wave i:nth-child(5) {
          animation-delay: -0.2s;
          height: 14px;
        }

        .teacher-wave i:nth-child(6) {
          animation-delay: -0.5s;
          height: 8px;
        }

        .teacher-wave i:nth-child(7) {
          animation-delay: -0.7s;
          height: 12px;
        }

        .teacher-wave i:nth-child(8) {
          animation-delay: -0.3s;
          height: 7px;
        }

        .teacher-wave i:nth-child(9) {
          animation-delay: -0.9s;
          height: 10px;
        }

        .mini-board {
          height: 100%;
          min-height: 390px;
          display: flex;
          flex-direction: column;
          background: #f4f0e7;
          color: #18202a;
        }

        .board-top {
          height: 35px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 13px;
          color: #515d65;
          font-size: 8px;
          font-weight: 800;
          letter-spacing: 0.09em;
          border-bottom: 1px solid rgba(27, 35, 40, 0.12);
          background: #ece7dc;
        }

        .live-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #5ac59e;
          box-shadow: 0 0 7px rgba(90, 197, 158, 0.6);
        }

        .board-svg {
          width: 100%;
          height: calc(100% - 35px);
          padding: 12px;
        }

        .leaf-shape {
          animation: leafPulse 4s ease-in-out infinite;
          transform-origin: 265px 165px;
        }

        .sun-rays {
          animation: sunPulse 3s ease-in-out infinite;
          transform-origin: 82px 78px;
        }

        .board-caption {
          position: absolute;
          bottom: 15px;
          right: 25px;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 8px 10px;
          border-radius: 8px;
          background: rgba(14, 18, 24, 0.88);
          color: #cbd1da;
          font-size: 8px;
          box-shadow: 0 7px 20px rgba(0, 0, 0, 0.18);
        }

        .caption-dot {
          width: 5px;
          height: 5px;
          border-radius: 50%;
          background: #6fdfae;
        }

        .preview-board-panel {
          position: relative;
        }

        .preview-footer {
          height: 61px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 15px;
          border-top: 1px solid rgba(255, 255, 255, 0.065);
        }

        .mic-pill {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #8e96a6;
          font-size: 9px;
        }

        .mic-icon {
          width: 20px;
          height: 20px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          color: #62d8b0;
          background: rgba(98, 216, 176, 0.09);
          font-size: 8px;
        }

        .preview-actions {
          display: flex;
          align-items: center;
          gap: 9px;
          color: #7d8594;
          font-size: 9px;
        }

        .preview-actions a {
          width: 28px;
          height: 28px;
          display: grid;
          place-items: center;
          color: #111318;
          background: #f3f4f5;
          border-radius: 9px;
          transition:
            transform 0.2s ease,
            box-shadow 0.2s ease;
        }

        .preview-actions a:hover {
          transform: translateY(-2px);
          box-shadow: 0 7px 18px rgba(255, 255, 255, 0.15);
        }

        .floating-note {
          position: absolute;
          z-index: 5;
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 165px;
          padding: 10px 12px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 13px;
          background: rgba(13, 16, 22, 0.82);
          backdrop-filter: blur(15px);
          box-shadow: 0 15px 40px rgba(0, 0, 0, 0.3);
          animation: noteFloat 5s ease-in-out infinite;
        }

        .note-one {
          left: -18px;
          top: 150px;
        }

        .note-two {
          right: -15px;
          bottom: 112px;
          animation-delay: -2.4s;
        }

        .note-icon {
          width: 30px;
          height: 30px;
          display: grid;
          place-items: center;
          border-radius: 9px;
          color: #9b8dff;
          background: rgba(126, 106, 255, 0.12);
        }

        .note-icon.green {
          color: #62ddb1;
          background: rgba(98, 221, 177, 0.1);
        }

        .floating-note span:last-child {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        .floating-note b {
          color: #e5e8ee;
          font-size: 9px;
        }

        .floating-note small {
          color: #727b8b;
          font-size: 8px;
        }

        .trust-strip {
          max-width: 1240px;
          margin: -8px auto 0;
          padding: 0 24px 70px;
        }

        .trust-inner {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 30px;
          color: #626a78;
          font-size: 10px;
        }

        .trust-line {
          height: 1px;
          flex: 1;
          max-width: 190px;
          background: rgba(255, 255, 255, 0.07);
        }

        .section {
          max-width: 1240px;
          margin: 0 auto;
          padding: 125px 24px;
        }

        .section-head {
          max-width: 720px;
          margin-bottom: 55px;
        }

        .kicker {
          color: #8277e8;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        .section h2 {
          margin: 14px 0 16px;
          font-size: clamp(39px, 5vw, 64px);
          line-height: 1;
          letter-spacing: -0.058em;
          font-weight: 740;
        }

        .section-head p {
          margin: 0;
          color: #8f97a6;
          font-size: 15px;
          line-height: 1.7;
        }

        .feature-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          border-left: 1px solid rgba(255, 255, 255, 0.08);
        }

        .feature {
          min-height: 285px;
          padding: 25px;
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          position: relative;
          overflow: hidden;
          transition:
            background 0.3s ease,
            transform 0.3s ease;
        }

        .feature::after {
          content: "";
          position: absolute;
          width: 130px;
          height: 130px;
          right: -70px;
          bottom: -70px;
          border-radius: 50%;
          background: rgba(117, 98, 255, 0.15);
          filter: blur(25px);
          transition: 0.4s ease;
        }

        .feature:hover {
          background: rgba(255, 255, 255, 0.025);
        }

        .feature:hover::after {
          transform: scale(1.7);
        }

        .feature-number {
          color: #5f6674;
          font-size: 10px;
          font-weight: 750;
        }

        .feature-icon {
          width: 44px;
          height: 44px;
          display: grid;
          place-items: center;
          margin: 48px 0 24px;
          border: 1px solid rgba(255, 255, 255, 0.09);
          border-radius: 12px;
          color: #a093ff;
          background: rgba(121, 102, 255, 0.07);
        }

        .feature h3 {
          margin: 0 0 9px;
          font-size: 17px;
          letter-spacing: -0.025em;
        }

        .feature p {
          max-width: 230px;
          margin: 0;
          color: #747d8c;
          font-size: 12px;
          line-height: 1.7;
        }

        .dark-stage {
          max-width: 100%;
          background: #0b0e12;
          border-top: 1px solid rgba(255, 255, 255, 0.05);
          border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        }

        .how {
          display: grid;
          grid-template-columns: 0.78fr 1.22fr;
          gap: 90px;
          align-items: center;
        }

        .how-copy {
          position: sticky;
          top: 130px;
        }

        .how-copy p {
          max-width: 470px;
          color: #858e9e;
          font-size: 14px;
          line-height: 1.75;
        }

        .steps {
          display: flex;
          flex-direction: column;
          gap: 1px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
        }

        .step {
          display: grid;
          grid-template-columns: 60px 1fr;
          gap: 20px;
          padding: 35px 0;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          transition: padding 0.25s ease;
        }

        .step:hover {
          padding-left: 10px;
        }

        .step-id {
          color: #7066d8;
          font-size: 11px;
          font-weight: 800;
          padding-top: 3px;
        }

        .step h3 {
          margin: 0 0 8px;
          font-size: 21px;
          letter-spacing: -0.035em;
        }

        .step p {
          margin: 0;
          color: #777f8e;
          font-size: 13px;
          line-height: 1.7;
        }

        .manifesto {
          text-align: center;
          padding-top: 150px;
          padding-bottom: 150px;
        }

        .manifesto-inner {
          max-width: 920px;
          margin: 0 auto;
        }

        .manifesto h2 {
          margin: 16px auto 24px;
          font-size: clamp(43px, 6vw, 75px);
          line-height: 0.98;
          letter-spacing: -0.065em;
        }

        .manifesto h2 span {
          color: #777e8d;
        }

        .manifesto p {
          max-width: 610px;
          margin: 0 auto;
          color: #858e9c;
          font-size: 15px;
          line-height: 1.8;
        }

        .final-cta {
          position: relative;
          overflow: hidden;
          max-width: 1192px;
          margin: 0 auto 100px;
          padding: 85px 50px;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 28px;
          background:
            radial-gradient(
              circle at 82% 30%,
              rgba(113, 93, 255, 0.2),
              transparent 28%
            ),
            radial-gradient(
              circle at 15% 80%,
              rgba(65, 208, 180, 0.1),
              transparent 25%
            ),
            #0d1015;
          text-align: center;
        }

        .final-cta::before {
          content: "";
          position: absolute;
          width: 400px;
          height: 400px;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          border-radius: 50%;
          border: 1px solid rgba(141, 125, 255, 0.08);
          box-shadow:
            0 0 0 50px rgba(141, 125, 255, 0.025),
            0 0 0 100px rgba(141, 125, 255, 0.015);
          pointer-events: none;
        }

        .final-cta > * {
          position: relative;
          z-index: 2;
        }

        .final-cta h2 {
          max-width: 700px;
          margin: 12px auto 16px;
          font-size: clamp(39px, 5vw, 62px);
          line-height: 1;
          letter-spacing: -0.06em;
        }

        .final-cta p {
          max-width: 540px;
          margin: 0 auto 28px;
          color: #858e9e;
          font-size: 14px;
          line-height: 1.7;
        }

        footer {
          max-width: 1240px;
          margin: 0 auto;
          padding: 0 24px 35px;
        }

        .footer-line {
          height: 1px;
          background: rgba(255, 255, 255, 0.07);
          margin-bottom: 24px;
        }

        .footer-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          color: #626a77;
          font-size: 10px;
        }

        .footer-links {
          display: flex;
          gap: 20px;
        }

        .footer-links a:hover {
          color: #aab1bd;
        }

        @keyframes rise {
          from {
            opacity: 0;
            transform: translateY(18px);
          }

          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes breathe {
          0%,
          100% {
            transform: scale(0.94);
            opacity: 0.7;
          }

          50% {
            transform: scale(1.08);
            opacity: 1;
          }
        }

        @keyframes heroFloat {
          0%,
          100% {
            transform: translateY(0);
          }

          50% {
            transform: translateY(-10px);
          }
        }

        @keyframes noteFloat {
          0%,
          100% {
            transform: translateY(0);
          }

          50% {
            transform: translateY(-8px);
          }
        }

        @keyframes wave {
          0%,
          100% {
            transform: scaleY(0.65);
            opacity: 0.55;
          }

          50% {
            transform: scaleY(1.1);
            opacity: 1;
          }
        }

        @keyframes leafPulse {
          0%,
          100% {
            transform: rotate(0deg) scale(1);
          }

          50% {
            transform: rotate(-2deg) scale(1.025);
          }
        }

        @keyframes sunPulse {
          0%,
          100% {
            opacity: 0.65;
          }

          50% {
            opacity: 1;
          }
        }

        @media (max-width: 980px) {
          .nav-links {
            gap: 18px;
            margin-left: 15px;
          }

          .hero {
            grid-template-columns: 1fr;
            padding-top: 150px;
            min-height: auto;
          }

          .hero-copy {
            text-align: center;
            display: flex;
            flex-direction: column;
            align-items: center;
          }

          .hero h1 {
            max-width: 780px;
          }

          .hero-description {
            max-width: 650px;
          }

          .classroom-preview {
            min-height: 570px;
          }

          .feature-grid {
            grid-template-columns: repeat(2, 1fr);
          }

          .how {
            grid-template-columns: 1fr;
            gap: 50px;
          }

          .how-copy {
            position: static;
          }
        }

        @media (max-width: 700px) {
          .nav-wrap {
            padding: 10px 12px;
          }

          .nav {
            min-height: 56px;
          }

          .nav-links,
          .login,
          .nav-cta,
          .account-pill,
          .logout {
            display: none;
          }

          .menu-button {
            display: flex;
          }

          .mobile-menu {
            position: absolute;
            top: 68px;
            left: 12px;
            right: 12px;
            display: ${menuOpen ? "flex" : "none"};
            flex-direction: column;
            padding: 12px;
            border: 1px solid rgba(255, 255, 255, 0.09);
            border-radius: 16px;
            background: rgba(11, 14, 19, 0.95);
            backdrop-filter: blur(20px);
          }

          .mobile-menu a,
          .mobile-menu button {
            padding: 14px;
            color: #aeb5c1;
            font-size: 13px;
            border-radius: 10px;
            border: 0;
            background: transparent;
            text-align: left;
            cursor: pointer;
          }

          .mobile-menu a:hover,
          .mobile-menu button:hover {
            background: rgba(255, 255, 255, 0.05);
            color: #fff;
          }

          .hero {
            padding: 125px 18px 60px;
          }

          .hero h1 {
            font-size: clamp(46px, 14vw, 65px);
          }

          .hero-description {
            font-size: 15px;
          }

          .hero-buttons {
            width: 100%;
            flex-direction: column;
          }

          .hero-primary,
          .hero-secondary {
            width: min(100%, 320px);
          }

          .classroom-preview {
            min-height: 440px;
          }

          .preview-window {
            transform: none;
            border-radius: 18px;
          }

          .preview-content {
            grid-template-columns: 1fr;
            min-height: auto;
          }

          .preview-teacher-panel {
            min-height: 245px;
          }

          .preview-board-panel {
            min-height: 280px;
          }

          .mini-board {
            min-height: 280px;
          }

          .note-one {
            left: -5px;
            top: 42px;
            transform: scale(0.82);
          }

          .note-two {
            right: -5px;
            bottom: 18px;
            transform: scale(0.82);
          }

          .trust-strip {
            padding-bottom: 30px;
          }

          .trust-inner {
            font-size: 8px;
            gap: 12px;
          }

          .section {
            padding: 85px 18px;
          }

          .feature-grid {
            grid-template-columns: 1fr;
          }

          .feature {
            min-height: 235px;
          }

          .manifesto {
            padding-top: 90px;
            padding-bottom: 90px;
          }

          .final-cta {
            margin: 0 18px 70px;
            padding: 65px 20px;
            border-radius: 22px;
          }

          .footer-row {
            flex-direction: column;
            align-items: flex-start;
            gap: 16px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          html {
            scroll-behavior: auto;
          }

          *,
          *::before,
          *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>

      <header className={`nav-wrap ${scrolled ? "scrolled" : ""}`}>
        <nav className="nav">
          <Logo />

          <div className="nav-links">
            <a href="#features">Why Tutaura</a>
            <a href="#how">How it works</a>
            <a href="#classroom">Classroom</a>
          </div>

          <div className="nav-actions">
            {!authLoading && isLoggedIn ? (
              <>
                <div
                  className="account-pill"
                  title={userEmail ?? ""}
                >
                  <span className="account-dot" />
                  <span>{accountLabel}</span>
                </div>

                <button
                  type="button"
                  className="logout"
                  onClick={handleLogout}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="login">
                  Log in
                </Link>

                <Link href={isLoggedIn ? "/teacher" : "/login"} className="nav-cta">
                  Start learning
                  <Icon name="arrow" size={14} />
                </Link>
              </>
            )}

            <button
              className="menu-button"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Icon name="menu" size={18} />
            </button>
          </div>
        </nav>

        <div className="mobile-menu">
          <a
            href="#features"
            onClick={() => setMenuOpen(false)}
          >
            Why Tutaura
          </a>

          <a
            href="#how"
            onClick={() => setMenuOpen(false)}
          >
            How it works
          </a>

          <a
            href="#classroom"
            onClick={() => setMenuOpen(false)}
          >
            Classroom
          </a>

          {authLoading ? null : isLoggedIn ? (
            <>
              <div className="mobile-account">
                <span>{userEmail}</span>
              </div>

              <button
                type="button"
                className="mobile-logout"
                onClick={handleLogout}
              >
                Log out
              </button>
            </>
          ) : (
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
            >
              Start learning
            </Link>
          )}
        </div>
      </header>

      <section className="hero" id="classroom">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            A new way to learn with AI
          </div>

          <h1>
            Meet the teacher
            <br />
            <span className="muted">
              who teaches with you.
            </span>
          </h1>

          <p className="hero-description">
            Tutaura turns learning into a live conversation. Ask anything,
            answer naturally, and watch your AI teacher explain the idea on
            the board as the lesson moves forward.
          </p>

          <div className="hero-buttons">
            <Link href={isLoggedIn ? "/teacher" : "/login"} className="hero-primary">
              Start a lesson
              <Icon name="arrow" size={16} />
            </Link>

            <a href="#how" className="hero-secondary">
              <span className="play-circle">
                <Icon name="play" size={11} />
              </span>
              See how it works
            </a>
          </div>

          <div className="hero-proof">
            <span className="proof-line" />
            <span>No complicated setup. Just start talking.</span>
          </div>
        </div>

        <ClassroomPreview />
      </section>

      <div className="trust-strip">
        <div className="trust-inner">
          <span className="trust-line" />
          <span>LIVE VOICE</span>
          <span>VISUAL EXPLANATIONS</span>
          <span>PERSONALIZED LEARNING</span>
          <span className="trust-line" />
        </div>
      </div>

      <section className="section" id="features">
        <div className="section-head">
          <span className="kicker">Why Tutaura</span>

          <h2>
            Learning should feel like a class, not a search box.
          </h2>

          <p>
            Tutaura is built around the moment that matters: when you are
            actually trying to understand something.
          </p>
        </div>

        <div className="feature-grid">
          {features.map((feature) => (
            <article
              className="feature"
              key={feature.number}
            >
              <div className="feature-number">
                {feature.number}
              </div>

              <div className="feature-icon">
                <Icon name={feature.icon} size={20} />
              </div>

              <h3>{feature.title}</h3>

              <p>{feature.text}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="dark-stage">
        <section className="section" id="how">
          <div className="how">
            <div className="how-copy">
              <span className="kicker">How it works</span>

              <h2>
                One conversation. A whole classroom.
              </h2>

              <p>
                There is no complicated lesson builder between you and the
                teacher. Start the class, talk naturally and let Tutaura build
                the explanation around your question.
              </p>

              <Link
                href="/login"
                className="hero-primary"
                style={{ marginTop: 18 }}
              >
                Enter the classroom
                <Icon name="arrow" size={15} />
              </Link>
            </div>

            <div className="steps">
              {steps.map((step) => (
                <article
                  className="step"
                  key={step.id}
                >
                  <div className="step-id">
                    {step.id}
                  </div>

                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className="section manifesto">
        <div className="manifesto-inner">
          <span className="kicker">
            Built for understanding
          </span>

          <h2>
            Don't just get the answer.
            <br />
            <span>Get the idea.</span>
          </h2>

          <p>
            From a difficult maths problem to a science concept you cannot
            picture, Tutaura can explain it aloud and make the visual when the
            lesson needs one.
          </p>
        </div>
      </section>

      <section className="final-cta">
        <span className="kicker">
          Your classroom is ready
        </span>

        <h2>
          Let's make learning feel alive.
        </h2>

        <p>
          Meet your AI teacher and start your first lesson with Tutaura.
        </p>

        <Link href="/login" className="hero-primary">
          Start learning
          <Icon name="arrow" size={16} />
        </Link>
      </section>

      <footer>
        <div className="footer-line" />

        <div className="footer-row">
          <span>
           © 2026 Tutaura
          </span>

          <div className="footer-links">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>

            <Link href="/login">
              Classroom
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}