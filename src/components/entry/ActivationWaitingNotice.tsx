export function ActivationWaitingNotice({ message, error }: { message: string; error: string }) {
  return (
    <>
      <p role="status">{message}</p>
      {error && (
        <p className="bw-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
