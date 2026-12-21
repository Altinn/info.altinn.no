import { Alert, Button } from "@digdir/designsystemet-react";
import { LinkIcon } from "@navikt/aksel-icons";
import { useEffect, useState } from "react";
import { UiText } from "../UiLanguage/UiLanguage";
import "./CopyLinkButton.scss";

const CONFIRMATION_DURATION_MS = 3000;

interface CopyLinkButtonProps {
  /** The id of the element on this page that the copied link points to */
  anchorId: string;
  label: string;
  copiedMessage: string;
}

const CopyLinkButton = ({
  anchorId,
  label,
  copiedMessage,
}: CopyLinkButtonProps) => {
  const [isCopied, setIsCopied] = useState(false);

  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(
      () => setIsCopied(false),
      CONFIRMATION_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, [isCopied]);

  const copyLink = async () => {
    setIsCopied(await copyToClipboard(linkToAnchor(anchorId)));
  };

  return (
    <div className="copy-link-button">
      <Button
        variant="tertiary"
        data-color="neutral"
        data-size="sm"
        onClick={copyLink}
      >
        <LinkIcon aria-hidden="true" />
        <UiText>{label}</UiText>
      </Button>
      {/* The live region has to be on the page before the message, or screen
          readers don't announce it */}
      <div role="status" aria-live="polite">
        {isCopied && (
          <Alert data-color="success" data-size="sm">
            <UiText>{copiedMessage}</UiText>
          </Alert>
        )}
      </div>
    </div>
  );
};

function linkToAnchor(anchorId: string): string {
  const url = new URL(window.location.href);
  url.hash = anchorId;
  return url.href;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default CopyLinkButton;
