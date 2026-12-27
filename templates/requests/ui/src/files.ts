const LARGEST_DOCUMENT = 5 * 1024 * 1024;
const DOCUMENT_ENDINGS = [".pdf", ".html", ".htm", ".md", ".markdown"];

export const MOST_FILES = 4;
export const CHOOSABLE = ["image/*", ...DOCUMENT_ENDINGS].join(",");

const UNSUPPORTED = "Only photos and PDF, HTML or MD files can be added.";
const TOO_LARGE = "The file is too large. The limit is 5 MB.";
const TOO_MANY = `You can add at most ${MOST_FILES} files to a message.`;

export const isPhoto = (file: File) => file.type.startsWith("image/");

const isDocument = (file: File) => DOCUMENT_ENDINGS.some((ending) => file.name.toLowerCase().endsWith(ending));

function problemOf(file: File): string | null {
  if (isPhoto(file)) {
    return null;
  }
  if (!isDocument(file)) {
    return UNSUPPORTED;
  }
  return file.size > LARGEST_DOCUMENT ? TOO_LARGE : null;
}

export function taken(files: File[], room: number): { files: File[]; problem: string | null } {
  const good = files.filter((file) => problemOf(file) === null);
  const refused = files.map(problemOf).find((problem) => problem !== null);
  return { files: good.slice(0, room), problem: refused ?? (good.length > room ? TOO_MANY : null) };
}
