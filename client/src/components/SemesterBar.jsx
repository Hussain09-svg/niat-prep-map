import React from 'react';
import { GraduationCap } from 'lucide-react';

export default function SemesterBar({ semesters = [], selectedSemester, onSelectSemester }) {
  const list =
    semesters.length > 0
      ? semesters
      : Array.from({ length: 8 }, (_, idx) => ({
          id: idx + 1,
          short_name: `Sem ${idx + 1}`,
          name: `Semester ${idx + 1}`,
        }));

  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 sm:px-6">
        <div className="hidden shrink-0 items-center gap-1.5 py-3 text-xs font-semibold tracking-wide text-slate-500 uppercase sm:flex">
          <GraduationCap className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <span>B.Tech CSE</span>
        </div>

        <div
          role="tablist"
          aria-label="Select semester"
          className="no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto py-1"
        >
          {list.map((sem) => {
            const active = Number(selectedSemester) === Number(sem.id);
            return (
              <button
                key={sem.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={(e) => {
                  onSelectSemester(sem.id);
                  e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }}
                className={`shrink-0 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {sem.short_name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
