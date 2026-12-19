export function WorkflowIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-lg rounded-3xl border border-indigo-100/80 bg-white/90 p-5 shadow-xl shadow-indigo-500/10 backdrop-blur">
      <svg
        viewBox="0 0 460 280"
        className="h-auto w-full"
        role="img"
        aria-label="Illustration showing multiple CSV and JSON digital record files combining into one clear chronological timeline"
      >
        <defs>
          <linearGradient id="ccHeroBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#EEF2FF" />
            <stop offset="50%" stopColor="#ECFEFF" />
            <stop offset="100%" stopColor="#FFF1F2" />
          </linearGradient>
          <linearGradient id="ccLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="50%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#14B8A6" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="460" height="280" rx="20" fill="url(#ccHeroBg)" />

        {/* Left: 3 Source File Cards */}
        <g transform="translate(22, 28)">
          <rect width="128" height="58" rx="12" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="1.5" />
          <rect x="12" y="14" width="28" height="28" rx="8" fill="#EFF6FF" />
          <text x="26" y="32" textAnchor="middle" fontSize="9" fontWeight="700" fill="#2563EB">
            CSV
          </text>
          <text x="48" y="26" fontSize="10.5" fontWeight="700" fill="#0F172A">
            Login Records
          </text>
          <text x="48" y="40" fontSize="9" fill="#64748B">
            Sign-ins &amp; devices
          </text>
        </g>

        <g transform="translate(22, 110)">
          <rect width="128" height="58" rx="12" fill="#FFFFFF" stroke="#C7D2FE" strokeWidth="1.5" />
          <rect x="12" y="14" width="28" height="28" rx="8" fill="#EEF2FF" />
          <text x="26" y="32" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#4F46E5">
            JSON
          </text>
          <text x="48" y="26" fontSize="10.5" fontWeight="700" fill="#0F172A">
            Network Logs
          </text>
          <text x="48" y="40" fontSize="9" fill="#64748B">
            IP &amp; server activity
          </text>
        </g>

        <g transform="translate(22, 192)">
          <rect width="128" height="58" rx="12" fill="#FFFFFF" stroke="#99F6E4" strokeWidth="1.5" />
          <rect x="12" y="14" width="28" height="28" rx="8" fill="#F0FDFA" />
          <text x="26" y="32" textAnchor="middle" fontSize="9" fontWeight="700" fill="#0D9488">
            CSV
          </text>
          <text x="48" y="26" fontSize="10.5" fontWeight="700" fill="#0F172A">
            Transactions
          </text>
          <text x="48" y="40" fontSize="9" fill="#64748B">
            Transfers &amp; files
          </text>
        </g>

        {/* Flow connectors */}
        <path
          d="M 152 57 C 192 57, 190 140, 224 140"
          fill="none"
          stroke="#60A5FA"
          strokeWidth="2.5"
          strokeDasharray="5 4"
        />
        <path
          d="M 152 139 L 224 140"
          fill="none"
          stroke="#818CF8"
          strokeWidth="2.5"
          strokeDasharray="5 4"
        />
        <path
          d="M 152 221 C 192 221, 190 140, 224 140"
          fill="none"
          stroke="#2DD4BF"
          strokeWidth="2.5"
          strokeDasharray="5 4"
        />

        {/* Center merge badge */}
        <circle cx="224" cy="140" r="14" fill="#FFFFFF" stroke="url(#ccLine)" strokeWidth="2.5" />
        <path d="M219 140 L229 140 M225 135 L230 140 L225 145" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />

        {/* Right: Unified Chronological Timeline Card */}
        <g transform="translate(248, 28)">
          <rect width="190" height="224" rx="16" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
          <text x="16" y="26" fontSize="11" fontWeight="700" fill="#0F172A">
            One Clear Timeline
          </text>
          <text x="16" y="40" fontSize="8.5" fill="#64748B">
            Aligned by exact time &amp; shared details
          </text>

          {/* Vertical timeline spine */}
          <line x1="28" y1="62" x2="28" y2="198" stroke="#CBD5E1" strokeWidth="2" />

          {/* Event 1 */}
          <circle cx="28" cy="70" r="6" fill="#3B82F6" />
          <rect x="44" y="56" width="130" height="36" rx="8" fill="#EFF6FF" />
          <text x="52" y="70" fontSize="9.5" fontWeight="700" fill="#1E3A8A">
            09:00 · User Signed In
          </text>
          <text x="52" y="83" fontSize="8.5" fill="#475569">
            user_101 · device_A
          </text>

          {/* Event 2 */}
          <circle cx="28" cy="122" r="6" fill="#6366F1" />
          <rect x="44" y="108" width="130" height="36" rx="8" fill="#EEF2FF" />
          <text x="52" y="122" fontSize="9.5" fontWeight="700" fill="#3730A3">
            09:05 · Server Connection
          </text>
          <text x="52" y="135" fontSize="8.5" fill="#475569">
            Shared IP 192.0.2.10
          </text>

          {/* Event 3 */}
          <circle cx="28" cy="174" r="6" fill="#14B8A6" />
          <rect x="44" y="160" width="130" height="36" rx="8" fill="#F0FDFA" />
          <text x="52" y="174" fontSize="9.5" fontWeight="700" fill="#115E59">
            09:45 · Archive Downloaded
          </text>
          <text x="52" y="187" fontSize="8.5" fill="#475569">
            Linked to user_101
          </text>
        </g>
      </svg>
    </div>
  );
}
