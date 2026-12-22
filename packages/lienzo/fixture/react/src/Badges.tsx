import { Badge } from "./Badge.tsx";

export function Badges() {
  return (
    <div className="flex gap-2 p-6">
      {["one", "two"].map((name) => (
        <Badge key={name} id={name}>
          New
        </Badge>
      ))}
      <Badge id="memoized">Old</Badge>
    </div>
  );
}
