export function Button(props: { label: string; wide?: boolean }) {
  return (
    <button id="button" className="button" style={{ width: props.wide ? "100%" : undefined }}>
      {props.label}
    </button>
  );
}
