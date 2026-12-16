import {Badge, Banner} from '@altinn/altinn-components';
import {RichTextArea} from '/App.Components';

import './BannerBlock.scss';

const strongColors = [
  'company',
  'info',
  'success',
  'warning',
  'danger',
] as const;

const BannerBlock = ({
  message,
  isActive,
  badgeText,
  colorTheme,
  variant,
}: any) => {
  if (!isActive) {
    return null;
  }

  // Global top banner: the altinn-components Banner. variant="strong" takes its
  // color from the parent's data-color context, and "company" is not a valid
  // Banner `color` value, so the wrapper sets data-color instead.
  if (variant === 'strong') {
    return (
      <div
        className="banner-block-strong"
        data-color={
          strongColors.includes(colorTheme as (typeof strongColors)[number])
            ? colorTheme
            : 'company'
        }
      >
        <Banner
          variant="strong"
          sticky={false}
          title={
            <>
              {badgeText && (
                <Badge label={badgeText} size="sm" className="altinn-badge" />
              )}
              <RichTextArea {...message} />
            </>
          }
        />
      </div>
    );
  }

  // Inline CMS content block: editor-chosen color (light tinted surface),
  // no leading icon. This is the original BannerBlock rendering.
  const validColors = [
    'accent',
    'success',
    'warning',
    'danger',
    'info',
  ] as const;
  const themeColor = validColors.includes(
    colorTheme as (typeof validColors)[number],
  )
    ? (colorTheme as (typeof validColors)[number])
    : 'accent';

  return (
    <section
      className="banner-block"
      role="status"
      aria-live="polite"
      data-color={themeColor}
    >
      <div className="banner-block__content">
        {badgeText && (
          <Badge
            label={badgeText}
            size="sm"
            className="altinn-badge"
          />
        )}
        {message && <RichTextArea {...message} />}
      </div>
    </section>
  );
};

export default BannerBlock;
