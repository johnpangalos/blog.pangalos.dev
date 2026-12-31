import { Component, useCallback, useState, type ReactNode } from "react";
import type { EditorStore } from "../../../../lib/editor/store";
import { RichEditorBar, type ActionsProps } from "./EditorBar";
import FieldsPopover, { type PopoverRequest } from "./FieldsPopover";
import MdxEditor from "./MdxEditor";

/** The post itself is kept outside of the editor, so a crash loses nothing. */
export class CrashGuard extends Component<{
  onCrash: (error: unknown) => void;
  children: ReactNode;
}> {
  state = { hasCrashed: false };

  static getDerivedStateFromError() {
    return { hasCrashed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onCrash(error);
  }

  render() {
    if (this.state.hasCrashed) return null;
    return this.props.children;
  }
}

export default function RichEditor({
  store,
  ...actions
}: ActionsProps & { store: EditorStore }) {
  const [request, setRequest] = useState<PopoverRequest | null>(null);

  const handleClose = useCallback(
    (isDone: boolean) => {
      setRequest(null);
      const { selection } = store.getState();
      if (isDone && selection) store.requestCursor(selection);
    },
    [store],
  );

  return (
    // The popover is placed in here, so that it scrolls with the post.
    <div data-editor className="relative">
      <RichEditorBar store={store} openPopover={setRequest} {...actions} />
      <MdxEditor store={store} openPopover={setRequest} />
      {request && <FieldsPopover request={request} onClose={handleClose} />}
    </div>
  );
}
