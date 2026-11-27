import { useState, type FormEvent } from 'react';

// Mirrors the backend's IsValidAlias rule (2–64 letters, digits, hyphens)
const ALIAS_PATTERN = /^[a-zA-Z0-9-]{2,64}$/;

function validate(fullUrl: string, customAlias: string): string | null {
  if (!fullUrl) return 'URL is required.';
  try {
    const { protocol } = new URL(fullUrl);
    if (protocol !== 'http:' && protocol !== 'https:') throw new Error();
  } catch {
    return 'Please enter a valid URL, including http:// or https://.';
  }
  if (customAlias && !ALIAS_PATTERN.test(customAlias)) {
    return 'Alias may only contain letters, numbers, and hyphens (2–64 characters).';
  }
  return null;
}

interface ShortenFormProps {
  onSubmit: (fullUrl: string, customAlias?: string) => Promise<boolean>;
  disabled?: boolean;
}

export function ShortenForm({ onSubmit, disabled }: ShortenFormProps) {
  const [fullUrl, setFullUrl] = useState('');
  const [customAlias, setCustomAlias] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const url = fullUrl.trim();
    const alias = customAlias.trim();

    const problem = validate(url, alias);

    if (problem) {
      setValidationError(problem);
      return;
    }

    setValidationError(null);
    setSubmitting(true);
    try {
      const succeeded = await onSubmit(url, alias || undefined);
      if (succeeded) {
        setFullUrl('');
        setCustomAlias('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="shorten-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="fullUrl">Long URL</label>
        <input
          id="fullUrl"
          type="url"
          placeholder="https://example.com/very/long/path"
          value={fullUrl}
          onChange={(e) => {
            setFullUrl(e.target.value);
            setValidationError(null);
          }}
          disabled={disabled || submitting}
          aria-required="true"
          aria-invalid={!!validationError}
          aria-describedby={validationError ? 'form-error' : undefined}
        />
      </div>

      <div className="field">
        <label htmlFor="customAlias">
          Custom alias <span className="optional">(optional)</span>
        </label>
        <input
          id="customAlias"
          type="text"
          placeholder="my-custom-alias"
          value={customAlias}
          onChange={(e) => {
            setCustomAlias(e.target.value);
            setValidationError(null);
          }}
          disabled={disabled || submitting}
          aria-invalid={!!validationError}
          aria-describedby={validationError ? 'form-error' : undefined}
        />
      </div>

      {validationError && (
        <p id="form-error" className="error" role="alert">
          {validationError}
        </p>
      )}

      <button type="submit" className="btn-primary" disabled={disabled || submitting}>
        {submitting ? 'Shortening…' : 'Shorten URL'}
      </button>
    </form>
  );
}
