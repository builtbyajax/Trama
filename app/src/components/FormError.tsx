export function FormError({ message, id }: { message: string; id?: string }) {
  if (!message) return null;

  return (
    <p className="form-error" id={id} role="alert">
      {message}
    </p>
  );
}
