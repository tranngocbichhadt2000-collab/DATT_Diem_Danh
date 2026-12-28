import { lockTimetable, withTransaction } from '../../db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { findPage, searchFilter } from '../../lib/request.js';
import { CourseClass } from '../../models/CourseClass.js';
import { publicSubject, Subject } from '../../models/Subject.js';

async function findSubject(id) {
  const subject = await Subject.findById(id);
  if (!subject) throw notFound('Không tìm thấy môn học');
  return subject;
}

export async function listSubjects({ search, page, pageSize }) {
  const { rows, total } = await findPage(Subject, searchFilter(search), {
    page,
    pageSize,
    sort: { code: 1 },
  });
  return { items: rows.map(publicSubject), total };
}

export const createSubject = async (fields) => publicSubject(await Subject.create(fields));

export async function updateSubject(id, changes) {
  const subject = await findSubject(id);
  subject.set(changes);
  await subject.save();
  return publicSubject(subject);
}

export async function deleteSubject(id) {
  await findSubject(id);
  await withTransaction(async (dbSession) => {
    // Locked, so no class can take this subject between the check and the delete.
    await lockTimetable(dbSession);
    if (await CourseClass.exists({ subject: id }).session(dbSession)) {
      throw new AppError(409, 'IN_USE', 'Môn học đang có lớp học phần nên không thể xóa');
    }
    await Subject.deleteOne({ _id: id }, { session: dbSession });
  });
}
