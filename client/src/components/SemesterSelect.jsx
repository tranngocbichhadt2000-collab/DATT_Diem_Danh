import { FilterSelect } from './Search.jsx';

export function SemesterSelect({ semesters, semester, setSemester }) {
  if (semesters.length === 0) return null;
  return (
    <FilterSelect
      label="Học kỳ"
      value={semester}
      onChange={(event) => setSemester(event.target.value)}
    >
      {semesters.map((item) => (
        <option key={item}>{item}</option>
      ))}
    </FilterSelect>
  );
}
