import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $generateHtmlFromNodes } from "@lexical/html";
import { $generateNodesFromDOM } from "@lexical/html";
import { $getRoot, $getSelection, $insertNodes, $isRangeSelection } from "lexical";
import { IconEyeOff, IconBold, IconItalic, IconStrikethrough } from "@tabler/icons-react";
import { POST_FORMATS, type PostFormat } from "@ostracon/shared/rich-text";

import { AutoFocusPlugin } from "@lexical/react/LexicalAutoFocusPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";

// Import basic markdown transformers
import {
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  INLINE_CODE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  STRIKETHROUGH,
} from "@lexical/markdown";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";

// Import only the node types we need for basic formatting
import { TextNode } from "lexical";
import { CodeNode } from "@lexical/code";
import { POST_EDITOR_THEME } from "@/lib/editor-theme";
import { MentionPlugin } from "@/components/feed/mention-plugin";

// Define the basic transformers we want to support
const BASIC_TRANSFORMERS = [
  BOLD_STAR,
  BOLD_UNDERSCORE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  STRIKETHROUGH,
  INLINE_CODE,
];

// The toolbar's icons; the formats, labels and markers are shared with the
// app's formatting bar (packages/shared/src/rich-text.ts).
const FORMAT_ICONS: Record<PostFormat, typeof IconBold> = {
  bold: IconBold,
  italic: IconItalic,
  strike: IconStrikethrough,
  spoiler: IconEyeOff,
};

interface EditorContentPluginProps {
  onChange: (text: string) => void;
}

function Toolbar(): React.ReactNode {
  const [editor] = useLexicalComposerContext();

  const wrapSelection = (prefix: string, suffix = prefix) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const text = selection.getTextContent();
      if (!text) {
        selection.insertText(`${prefix}${suffix}`);
      } else {
        selection.insertText(`${prefix}${text}${suffix}`);
      }
    });
  };

  return (
    <div className="flex items-center gap-1 rounded-pill bg-paper p-1 border border-rule self-start mb-2">
      {POST_FORMATS.map((f) => {
        const FormatIcon = FORMAT_ICONS[f.key];
        return (
          <span key={f.key} className="contents">
            {f.key === "spoiler" && <div className="w-px h-5 bg-rule mx-1" />}
            <ToolbarButton label={f.label} onClick={() => wrapSelection(f.marker)}>
              <FormatIcon size={14} />
              {f.key === "spoiler" && <span className="ml-1 text-xs">{f.label}</span>}
            </ToolbarButton>
          </span>
        );
      })}
    </div>
  );
}

function ToolbarButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex min-h-9 items-center rounded-pill px-2.5 py-1 text-pencil hover:bg-sand hover:text-ink transition-colors"
    >
      {children}
    </button>
  );
}

function OnChangePlugin({
  onChange,
}: EditorContentPluginProps): React.ReactNode {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(async () => {
        const rootNode = editor.getEditorState()._nodeMap.get("root");
        const plainText = rootNode ? rootNode.getTextContent() : "";

        let htmlContent = $generateHtmlFromNodes(editor);
        htmlContent = htmlContent.replace(/^(<p>(<br>)?<\/p>)+/, "");

        onChange(plainText.trim() === "" ? "" : htmlContent);
      });
    });
  }, [editor, onChange]);

  return null;
}

// Add a plugin to handle initial content
function InitialContentPlugin({
  html,
}: {
  html: string | null;
}): React.ReactNode {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!html) return;

    // Only set the content if it's not empty and not already set
    editor.update(() => {
      const root = $getRoot();
      if (root.getTextContent().trim() !== "") {
        // Content is already set, don't override
        return;
      }

      // Parse the HTML and insert nodes
      const parser = new DOMParser();
      const dom = parser.parseFromString(html, "text/html");
      const nodes = $generateNodesFromDOM(editor, dom);

      // Insert the nodes
      $getRoot().select();
      $insertNodes(nodes);
    });
  }, [editor, html]);

  return null;
}

interface PostEditorProps {
  onChange?: (text: string) => void;
  initialContent?: string | null;
  placeholder?: string;
}

export default function PostEditor({
  onChange = () => {},
  initialContent = null,
  placeholder = "Start typing here...",
}: PostEditorProps): React.ReactNode {
  // Lexical Editor with simplified theme
  // Shared with the HTML sanitiser, which allows only these class names.
  const initialTheme = POST_EDITOR_THEME;

  const initialConfig = {
    namespace: "post",
    theme: initialTheme,
    onError: (error: Error) => {
      console.error("Lexical Editor Error:", error);
    },
    nodes: [
      TextNode,
      CodeNode, // Needed for inline code
    ],
  };

  return (
    <div className={`flex-grow relative flex w-full`}>
      <LexicalComposer initialConfig={initialConfig}>
        <AutoFocusPlugin />
        <div className="flex flex-col w-full">
          <Toolbar />
        <div className="relative flex flex-grow">
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className={`flex-grow w-full min-h-[260px] bg-transparent font-reading text-body-lg text-ink outline-none`}
            />
          }
          placeholder={
            <div
              className={`absolute top-0 left-0 pointer-events-none font-reading text-body-lg text-pencil/80`}
            >
              {placeholder}
            </div>
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        </div>
        <HistoryPlugin />
        <MarkdownShortcutPlugin transformers={BASIC_TRANSFORMERS} />
        <OnChangePlugin onChange={onChange} />
        <MentionPlugin />
        {initialContent && <InitialContentPlugin html={initialContent} />}
        </div>
      </LexicalComposer>
    </div>
  );
}
