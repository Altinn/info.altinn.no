import { Details } from "@digdir/designsystemet-react";
import { RichTextArea } from "/App.Components";

const AccordionBlock = ({ heading, description, id, children }: any) => {
  return (
    <Details id={id} variant="default" data-color="neutral" data-size="md">
      <Details.Summary>{heading}</Details.Summary>
      <Details.Content>
        {description && <RichTextArea {...description} />}
        {children}
      </Details.Content>
    </Details>
  );
};

export default AccordionBlock;
