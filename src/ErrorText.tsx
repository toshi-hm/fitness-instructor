export const ErrorText = ({ error }: { error: Error | null }) =>
  error && (
    <p role="alert" className="text-sm text-alert">
      {error.message}
    </p>
  );
