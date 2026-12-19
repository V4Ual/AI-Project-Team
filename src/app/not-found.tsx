import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#060913] px-4 text-center text-slate-100">
      <h2 className="text-2xl font-bold text-white">Page Not Found</h2>
      <p className="mt-2 text-xs text-slate-400">
        Return to the Project AI Team 3D Studio.
      </p>
      <Link
        href="/"
        className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
      >
        Back to Studio
      </Link>
    </div>
  );
}
