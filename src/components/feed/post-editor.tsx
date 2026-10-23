import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $generateHtmlFromNodes } from "@lexical/html";
import { $generateNodesFromDOM } from "@lexical/html";
import { $getRoot, $getSelection, $insertNodes, $isRangeSelection } from "lexical";
import { IconEyeOff, IconBold, IconItalic } from "@tabler/icons-react";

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
} from "@lexical/markdown";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";

// Import only the node types we need for basic formatting
import { TextNode } from "lexical";
import { CodeNode } from "@lexical/code";

// Define the basic transformers we want to support
const BASIC_TRANSFORMERS = [
  BOLD_STAR,
  BOLD_UNDERSCORE,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  INLINE_CODE,
];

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
    <div className="flex items-center gap-1 p-1.5 border border-b-0 border-neutral-300 dark:border-neutral-800 rounded-t bg-neutral-50 dark:bg-neutral-900/50">
      <ToolbarButton label="Bold" onClick={() => wrapSelection("**")}>
        <IconBold size={14} />
      </ToolbarButton>
      <ToolbarButton label="Italic" onClick={() => wrapSelection("_")}>
        <IconItalic size={14} />
      </ToolbarButton>
      <div className="w-px h-5 bg-neutral-300 dark:bg-neutral-700 mx-1" />
      <ToolbarButton label="Spoiler (content warning)" onClick={() => wrapSelection("||")}>
        <IconEyeOff size={14} />
        <span className="ml-1 text-xs">Spoiler</span>
      </ToolbarButton>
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
      className="flex items-center px-2 py-1 rounded text-dark/70 dark:text-light/70 hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-dark dark:hover:text-light transition-colors"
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
  const initialTheme = {
    text: {
      bold: `font-bold`,
      italic: `font-italic`,
      code: `font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded`,
    },
  };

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
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className={`flex-grow p-4 w-full min-h-full bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-900 outline-none focus:border-primary transition-all duration-300 ease-in-out`}
            />
          }
          placeholder={
            <div
              className={`absolute top-4 left-4 pointer-events-none opacity-50`}
            >
              {placeholder}
            </div>
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <HistoryPlugin />
        <MarkdownShortcutPlugin transformers={BASIC_TRANSFORMERS} />
        <OnChangePlugin onChange={onChange} />
        {initialContent && <InitialContentPlugin html={initialContent} />}
        </div>
      </LexicalComposer>
    </div>
  );
}
