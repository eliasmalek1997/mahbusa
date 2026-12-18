// Small stroke icons (24×24 viewBox), sized by the caller via className.
type P = { className?: string };
const base = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true,
};

export const HelpIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 3.8" />
    <circle cx="12" cy="17.3" r="0.4" fill="currentColor" />
  </svg>
);

export const ShareIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" />
    <path d="M5 12.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5" />
  </svg>
);

export const UndoIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

export const BulbIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
  </svg>
);

export const HistoryIcon = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5M12 7v5l3 2" />
  </svg>
);

export const CloseIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const ChevronLeft = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const ChevronRight = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const CheckIcon = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <path d="M5 12.5 10 17 19 7" />
  </svg>
);

export const LockIcon = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export const GroupIcon = ({ className = "w-4 h-4" }: P) => (
  <svg {...base} className={className}>
    <rect x="3" y="6" width="6" height="12" rx="1.5" />
    <rect x="9" y="6" width="6" height="12" rx="1.5" />
    <path d="M18 9l3 3-3 3" />
  </svg>
);

export const ArrowLeftIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M19 12H5M11 18l-6-6 6-6" />
  </svg>
);

export const ChatIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M20 12.5a7.5 7.5 0 0 1-11.1 6.6L4 20l1.1-4.3A7.5 7.5 0 1 1 20 12.5Z" />
    <path d="M9 11h.01M12.5 11h.01M16 11h.01" strokeWidth={2.6} />
  </svg>
);

export const SendIcon = ({ className = "w-5 h-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 12 20 4l-4.5 16-3.5-7-8-1Z" />
    <path d="m12 13 3.5-5" />
  </svg>
);
