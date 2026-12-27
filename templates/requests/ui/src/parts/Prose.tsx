import Markdown, { type Components, type Options } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

const plugins: Options["remarkPlugins"] = [[remarkGfm, { singleTilde: false }], remarkBreaks];

const elements: Components = {
  h1: "h3",
  h2: "h3",
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

export function Prose({ text }: { text: string }) {
  return (
    <div className="prose">
      <Markdown remarkPlugins={plugins} components={elements} disallowedElements={["img"]}>
        {text}
      </Markdown>
    </div>
  );
}
