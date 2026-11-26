const { PrismaClient } = require('./node_modules/@prisma/client');
const prisma = new PrismaClient();

async function check() {
  const alumni = await prisma.alumniRecord.findUnique({
    where: { id: 'cmw7zc03f000kts6wywj2djga' },
    include: {
      student: {
        include: {
          enrollments: {
            where: { school: { name: 'sool school' } },
            include: {
              academicYear: true,
              classGroup: true,
              section: true,
              results: {
                include: {
                  examSubject: {
                    include: {
                      exam: true
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  });

  console.log('Alumni student:', alumni?.student?.firstName, alumni?.student?.fatherName, alumni?.student?.permanentId);
  for (const enr of alumni?.student?.enrollments || []) {
    console.log(`\nEnrollment: ${enr.academicYear.name} ${enr.classGroup.level} Sec ${enr.section.name}`);
    for (const r of enr.results) {
      console.log(`  Term: ${r.examSubject.exam.term}, SubjectId: ${r.examSubject.subjectId}, Marks: ${r.marks}, Exam generalMax: ${r.examSubject.exam.generalMax}, Subject passMark: ${r.examSubject.passMark}, Exam ID: ${r.examSubject.examId}`);
    }
  }

  process.exit(0);
}

check().catch(e => { console.error(e); process.exit(1); });
