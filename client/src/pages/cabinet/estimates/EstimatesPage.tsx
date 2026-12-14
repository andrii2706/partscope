import { Route, Routes } from 'react-router-dom';
import { EstimateEditor } from './EstimateEditor';
import { EstimateList } from './EstimateList';

/** Кошториси СТО: список і редактор (/cabinet/estimates/:id) */
export default function EstimatesPage() {
  return (
    <Routes>
      <Route index element={<EstimateList />} />
      <Route path=":id" element={<EstimateEditor />} />
    </Routes>
  );
}
