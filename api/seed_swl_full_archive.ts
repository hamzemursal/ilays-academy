import { prisma } from "./src/lib/prisma.js";
import { hashPassword } from "./src/lib/passwords.js";

async function main() {
  console.log("Seeding comprehensive data for SWL School...");

  const school = await prisma.school.findFirst({
    where: { name: { contains: "swl", mode: "insensitive" } },
    include: {
      organization: true,
      subjects: true,
      academicYears: {
        include: {
          classes: {
            include: {
              sections: {
                include: {
                  enrollments: true,
                  subjects: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!school) {
    throw new Error("swl school not found!");
  }

  console.log(`Found school: ${school.name} (${school.id})`);

  // 1. Ensure Teachers exist for the school
  const teacherDefs = [
    { firstName: "Axmed", lastName: "Geedi Cali", email: "teacher.axmed@swl.school", empId: "EMP-SWL-01" },
    { firstName: "Maryan", lastName: "Warsame Jaamac", email: "teacher.maryan@swl.school", empId: "EMP-SWL-02" },
    { firstName: "Cali", lastName: "Xuseen Nuur", email: "teacher.cali@swl.school", empId: "EMP-SWL-03" },
    { firstName: "Farxaan", lastName: "Biixi Cismaan", email: "teacher.farxaan@swl.school", empId: "EMP-SWL-04" },
  ];

  const passwordHash = await hashPassword("Teacher#2026");
  const teacherRecords = [];

  for (const t of teacherDefs) {
    let user = await prisma.user.findUnique({ where: { email: t.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: t.email,
          passwordHash,
          firstName: t.firstName,
          lastName: t.lastName,
          role: "TEACHER",
          status: "ACTIVE",
          schoolId: school.id,
        },
      });
    }

    let teacher = await prisma.teacher.findFirst({ where: { userId: user.id } });
    if (!teacher) {
      teacher = await prisma.teacher.create({
        data: {
          organizationId: school.organizationId,
          userId: user.id,
          publicId: t.empId,
          phone: "+252 61 5000000",
        },
      });
    }

    const ts = await prisma.teacherSchool.findUnique({
      where: { teacherId_schoolId: { teacherId: teacher.id, schoolId: school.id } },
    });
    if (!ts) {
      await prisma.teacherSchool.create({
        data: { teacherId: teacher.id, schoolId: school.id },
      });
    }

    teacherRecords.push(teacher);
  }

  console.log(`Ensured ${teacherRecords.length} teachers.`);

  // 2. Fetch or create subjects
  const subjects = await prisma.subject.findMany({ where: { schoolId: school.id } });
  console.log(`School has ${subjects.length} subjects.`);

  const somaliFirstNames = [
    "Maxamed", "Cali", "Axmed", "Cabdi", "Yuusuf", "Xasan", "Ibraahim", "Cumar", "Jaamac", "Ismaaciil",
    "Aamina", "Sahra", "Deeqa", "Hani", "Nimco", "Fadumo", "Maryan", "Idil", "Hibaaq", "Shukri",
    "Guled", "Khaalid", "Liibaan", "Warsame", "Sharmaarke", "Nasra", "Asma", "Muna", "Leyla", "Sundus"
  ];
  const somaliFatherNames = [
    "Faarax", "Warsame", "Xuseen", "Biixi", "Cilmi", "Geedi", "Cismaan", "Nuur", "Khadar", "Rooble"
  ];
  const somaliGrandfatherNames = [
    "Jaamac", "Cali", "Maxamed", "Axmed", "Cabdiraxmaan", "Daahir", "Guleed", "Samatar", "Qaasim", "Ducaale"
  ];

  const adminUser = await prisma.user.findFirst({
    where: { schoolId: school.id, role: "SCHOOL_ADMIN" },
  }) || await prisma.user.findFirst({ where: { role: "SCHOOL_ADMIN" } });
  const adminId = adminUser!.id;

  // 3. Process Academic Years: specifically 2024-2025 and 2025-2026
  const targetYears = school.academicYears.filter(y => y.name.includes("2024-2025") || y.name.includes("2025-2026"));

  for (const year of targetYears) {
    console.log(`\n=== Processing Academic Year: ${year.name} (isCurrent: ${year.isCurrent}) ===`);

    // Ensure Exam Term 1 and Term 2 exist
    let examT1 = await prisma.exam.findFirst({
      where: { academicYearId: year.id, term: "TERM_1" },
    });
    if (!examT1) {
      examT1 = await prisma.exam.create({
        data: {
          schoolId: school.id,
          academicYearId: year.id,
          term: "TERM_1",
          generalMax: 100,
        },
      });
    }

    let examT2 = await prisma.exam.findFirst({
      where: { academicYearId: year.id, term: "TERM_2" },
    });
    if (!examT2) {
      examT2 = await prisma.exam.create({
        data: {
          schoolId: school.id,
          academicYearId: year.id,
          term: "TERM_2",
          generalMax: 100,
        },
      });
    }

    let studentIndex = 0;

    for (const classGroup of year.classes) {
      console.log(`Processing Class: ${classGroup.level} with ${classGroup.sections.length} sections...`);

      // Ensure ExamClass links
      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: examT1.id, classGroupId: classGroup.id } },
        update: {},
        create: { examId: examT1.id, classGroupId: classGroup.id },
      });
      await prisma.examClass.upsert({
        where: { examId_classGroupId: { examId: examT2.id, classGroupId: classGroup.id } },
        update: {},
        create: { examId: examT2.id, classGroupId: classGroup.id },
      });

      // Ensure ExamSubjects for each school subject
      const examSubjectsT1 = [];
      const examSubjectsT2 = [];

      for (const subj of subjects) {
        const es1 = await prisma.examSubject.upsert({
          where: { examId_classGroupId_subjectId: { examId: examT1.id, classGroupId: classGroup.id, subjectId: subj.id } },
          update: {},
          create: {
            examId: examT1.id,
            classGroupId: classGroup.id,
            subjectId: subj.id,
            maxMarks: 100,
            minMarks: 50,
            status: "ACTIVE",
          },
        });
        examSubjectsT1.push(es1);

        const es2 = await prisma.examSubject.upsert({
          where: { examId_classGroupId_subjectId: { examId: examT2.id, classGroupId: classGroup.id, subjectId: subj.id } },
          update: {},
          create: {
            examId: examT2.id,
            classGroupId: classGroup.id,
            subjectId: subj.id,
            maxMarks: 100,
            minMarks: 50,
            status: "ACTIVE",
          },
        });
        examSubjectsT2.push(es2);
      }

      for (const section of classGroup.sections) {
        // Link ExamSection
        await prisma.examSection.upsert({
          where: { examId_sectionId: { examId: examT1.id, sectionId: section.id } },
          update: {},
          create: { examId: examT1.id, sectionId: section.id },
        });
        await prisma.examSection.upsert({
          where: { examId_sectionId: { examId: examT2.id, sectionId: section.id } },
          update: {},
          create: { examId: examT2.id, sectionId: section.id },
        });

        // Assign all subjects to this section
        for (let i = 0; i < subjects.length; i++) {
          const s = subjects[i];
          await prisma.sectionSubject.upsert({
            where: { sectionId_subjectId: { sectionId: section.id, subjectId: s.id } },
            update: {},
            create: { sectionId: section.id, subjectId: s.id },
          });

          // Assign teacher to this section subject
          const assignedTeacher = teacherRecords[i % teacherRecords.length];
          const existingAssignment = await prisma.teacherAssignment.findFirst({
            where: {
              sectionId: section.id,
              subjectId: s.id,
              academicYearId: year.id,
            },
          });
          if (!existingAssignment) {
            await prisma.teacherAssignment.create({
              data: {
                schoolId: school.id,
                teacherId: assignedTeacher.id,
                sectionId: section.id,
                subjectId: s.id,
                academicYearId: year.id,
              },
            });
          }
        }

        // Check if section already has enrollments
        const existingEnrollments = await prisma.enrollment.findMany({
          where: { sectionId: section.id },
        });

        let enrollmentsToUse = existingEnrollments;

        if (existingEnrollments.length === 0) {
          // Create 5 students for this section
          console.log(`  Creating 5 students for ${classGroup.level} Section ${section.name}...`);
          const createdEnrollments = [];

          for (let roll = 1; roll <= 5; roll++) {
            studentIndex++;
            const fn = somaliFirstNames[(studentIndex * 3) % somaliFirstNames.length];
            const mn = somaliFatherNames[(studentIndex * 2) % somaliFatherNames.length];
            const ln = somaliGrandfatherNames[(studentIndex * 5) % somaliGrandfatherNames.length];
            const isFemale = ["Aamina", "Sahra", "Deeqa", "Hani", "Nimco", "Fadumo", "Maryan", "Idil", "Hibaaq", "Shukri", "Nasra", "Asma", "Muna", "Leyla", "Sundus"].includes(fn);

            const permId = `SWL-${year.name.slice(0, 4)}-${classGroup.level.replace("CLASS_", "C")}-${section.name}-${String(roll).padStart(2, "0")}`;

            let student = await prisma.student.findUnique({
              where: { permanentId: permId },
            });

            if (!student) {
              student = await prisma.student.create({
                data: {
                  organizationId: school.organizationId,
                  permanentId: permId,
                  firstName: fn,
                  fatherName: mn,
                  grandfatherName: ln,
                  gender: isFemale ? "FEMALE" : "MALE",
                  dateOfBirth: new Date("2014-04-12"),
                  phone: `+252 61 ${Math.floor(1000000 + Math.random() * 9000000)}`,
                  status: classGroup.level === "CLASS_8" && !year.isCurrent ? "ALUMNI" : "ACTIVE",
                },
              });

              // Add Guardian
              const guardian = await prisma.guardian.create({
                data: {
                  organizationId: school.organizationId,
                  publicId: `GRD-${permId}`,
                  firstName: mn,
                  lastName: ln,
                  phone: `+252 61 ${Math.floor(1000000 + Math.random() * 9000000)}`,
                  registeredSchoolId: school.id,
                },
              });

              await prisma.studentGuardian.create({
                data: {
                  studentId: student.id,
                  guardianId: guardian.id,
                  relationship: "Father",
                },
              });
            }

            const enrStatus = !year.isCurrent
              ? (classGroup.level === "CLASS_8" && roll <= 3 ? "ALUMNI" : "PROMOTED")
              : "ACTIVE";

            const enr = await prisma.enrollment.create({
              data: {
                studentId: student.id,
                schoolId: school.id,
                academicYearId: year.id,
                classGroupId: classGroup.id,
                sectionId: section.id,
                studentNumber: `SN-${permId}`,
                rollNumber: roll,
                status: enrStatus,
              },
            });

            createdEnrollments.push(enr);

            // Create Archived Document
            await prisma.studentDocument.create({
              data: {
                schoolId: school.id,
                studentId: student.id,
                kind: roll % 2 === 0 ? "BIRTH_CERTIFICATE" : "EDUCATION_CERTIFICATE",
                title: roll % 2 === 0 ? "Official Birth Certificate" : "Previous Academic Transcript",
                originalName: `doc_${student.permanentId}.pdf`,
                storageKey: `key_${student.permanentId}_${Date.now()}`,
                mimeType: "application/pdf",
                sizeBytes: 1024 * (40 + roll * 10),
                status: "VERIFIED",
                uploadedByUserId: adminId,
              },
            });
          }

          enrollmentsToUse = createdEnrollments;
        }

        // Create Attendance Records for these enrollments
        console.log(`  Generating attendance & marks for ${enrollmentsToUse.length} enrollments in ${classGroup.level} Section ${section.name}...`);
        const sampleDates = [
          new Date("2024-10-06"),
          new Date("2024-10-07"),
          new Date("2024-10-08"),
          new Date("2024-10-09"),
          new Date("2024-10-10"),
        ];

        for (const enr of enrollmentsToUse) {
          for (const d of sampleDates) {
            for (const sess of ["MORNING", "AFTERNOON"] as const) {
              const statusRand = Math.random();
              const attStatus = statusRand > 0.15 ? "PRESENT" : statusRand > 0.08 ? "LATE" : "ABSENT";
              await prisma.attendanceRecord.upsert({
                where: { enrollmentId_date_session: { enrollmentId: enr.id, date: d, session: sess } },
                update: {},
                create: {
                  enrollmentId: enr.id,
                  date: d,
                  session: sess,
                  status: attStatus,
                  markedByUserId: teacherRecords[0].userId,
                },
              });
            }
          }

          // Create Exam Results for Term 1 and Term 2
          for (const es of examSubjectsT1) {
            const marks = Math.floor(65 + Math.random() * 32); // 65 - 96
            await prisma.subjectResult.upsert({
              where: { enrollmentId_examSubjectId: { enrollmentId: enr.id, examSubjectId: es.id } },
              update: { marks, state: "PUBLISHED" },
              create: {
                enrollmentId: enr.id,
                examSubjectId: es.id,
                marks,
                state: "PUBLISHED",
                publishedByUserId: adminId,
                publishedAt: new Date("2024-12-20"),
              },
            });
          }

          for (const es of examSubjectsT2) {
            const marks = Math.floor(68 + Math.random() * 30); // 68 - 97
            await prisma.subjectResult.upsert({
              where: { enrollmentId_examSubjectId: { enrollmentId: enr.id, examSubjectId: es.id } },
              update: { marks, state: "PUBLISHED" },
              create: {
                enrollmentId: enr.id,
                examSubjectId: es.id,
                marks,
                state: "PUBLISHED",
                publishedByUserId: adminId,
                publishedAt: new Date("2025-05-15"),
              },
            });
          }
        }
      }
    }

    // Publish Results for Term 1 and Term 2
    await prisma.resultPublication.upsert({
      where: { id: `pub-${examT1.id}` },
      update: {},
      create: {
        id: `pub-${examT1.id}`,
        examId: examT1.id,
        schoolId: school.id,
        publishedByUserId: adminId,
        publishedCount: 80,
        classCount: 8,
        subjectCount: subjects.length,
      },
    });

    await prisma.resultPublication.upsert({
      where: { id: `pub-${examT2.id}` },
      update: {},
      create: {
        id: `pub-${examT2.id}`,
        examId: examT2.id,
        schoolId: school.id,
        publishedByUserId: adminId,
        publishedCount: 80,
        classCount: 8,
        subjectCount: subjects.length,
      },
    });

    console.log(`Academic Year ${year.name} seeded completely!`);
  }

  console.log("\nALL CLASSES, SECTIONS, STUDENTS, EXAMS, ATTENDANCE & TEACHERS SEEDED SUCCESSFULLY!");
}

main().catch(console.error).finally(() => prisma.$disconnect());
