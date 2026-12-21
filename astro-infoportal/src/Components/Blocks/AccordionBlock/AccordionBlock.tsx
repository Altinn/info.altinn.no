import { Details } from "@digdir/designsystemet-react";
import { RichTextArea } from "/App.Components";

const AccordionBlock = ({ heading, description, id, headingLevel, children }: any) => {
  const HeadingTag = headingLevel;
  return (
    <Details id={id} variant="default" data-color="neutral" data-size="md">
      <Details.Summary>{heading}</Details.Summary>
      <Details.Content>
        {headingLevel && <HeadingTag className="ds-sr-only">{heading}</HeadingTag>}
        {description && <RichTextArea {...description} />}
        {children}
      </Details.Content>
    </Details>
  );
};

export default AccordionBlock;
