const Icon = ({ path }: { path: string }) => (
  <svg className="icon" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const BackIcon = () => <Icon path="M12 4.5 6.5 10l5.5 5.5" />;
export const ForwardIcon = () => <Icon path="M8 4.5 13.5 10 8 15.5" />;
export const SendIcon = () => <Icon path="M10 16V4.5M5 9.5l5-5 5 5" />;
export const UpIcon = () => <Icon path="M4.5 12.5 10 7l5.5 5.5" />;
export const MoreIcon = () => <Icon path="M5 10h.01M10 10h.01M15 10h.01" />;
export const CloseIcon = () => <Icon path="m5.5 5.5 9 9M14.5 5.5l-9 9" />;
export const DownIcon = () => <Icon path="M4.5 7.5 10 13l5.5-5.5" />;
export const CheckIcon = () => <Icon path="m4.5 10.5 3.75 3.75 7.25-8" />;
export const ClipIcon = () => <Icon path="m15.5 9.5-5.6 5.6a3.2 3.2 0 0 1-4.5-4.5l6-6a2.1 2.1 0 0 1 3 3l-5.9 5.9a1 1 0 0 1-1.5-1.5l5.2-5.2" />;
export const FileIcon = () => <Icon path="M5 3.5h6.5L15 7v9.5H5zM11.5 3.5V7H15" />;
export const BellIcon = () => <Icon path="M5.5 13.5v-4a4.5 4.5 0 0 1 9 0v4l1.25 1.5H4.25zM8.5 17h3" />;
export const SearchIcon = () => <Icon path="M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11M13 13l3.5 3.5" />;
