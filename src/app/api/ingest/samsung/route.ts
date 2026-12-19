import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { parseSamsungHealthCsvFiles } from "@/lib/samsung-csv";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

const MAX_FILES = 12;
const MAX_TOTAL_BYTES = 50 * 1024 * 1024; // 50 MB
const BATCH_SIZE = 250;

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

// Single-user local/self-hosted import endpoint used by /settings.
// Gate behind an authenticated user session check once multi-user Auth is enabled.
export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with .csv files" },
      { status: 400 }
    );
  }

  const rawEntries = formData.getAll("files");
  const uploadedFiles = rawEntries.filter(
    (entry): entry is File => entry instanceof File && entry.size > 0
  );

  if (uploadedFiles.length === 0) {
    return NextResponse.json(
      { error: "Please attach at least one non-empty .csv file" },
      { status: 400 }
    );
  }

  if (uploadedFiles.length > MAX_FILES) {
    return NextResponse.json(
      { error: `Maximum ${MAX_FILES} files per import` },
      { status: 400 }
    );
  }

  const totalBytes = uploadedFiles.reduce((sum, f) => sum + f.size, 0);
  if (totalBytes > MAX_TOTAL_BYTES) {
    return NextResponse.json(
      { error: "Total upload size exceeds 50 MB limit" },
      { status: 400 }
    );
  }

  const parsedInput = await Promise.all(
    uploadedFiles.map(async (file) => ({
      name: file.name,
      content: await file.text(),
    }))
  );

  const { days, workouts, filesProcessed, warnings } =
    parseSamsungHealthCsvFiles(parsedInput);

  if (days.length === 0 && workouts.length === 0) {
    return NextResponse.json(
      {
        error: "No valid Samsung Health rows found in uploaded CSV files",
        warnings,
      },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Supabase server credentials (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured",
      },
      { status: 503 }
    );
  }

  const nowIso = new Date().toISOString();
  let daysUpserted = 0;

  if (days.length > 0) {
    const rows = days.map((d) => ({ ...d, updated_at: nowIso }));
    for (const batch of chunkArray(rows, BATCH_SIZE)) {
      const { data, error } = await supabase
        .from("daily_metrics")
        .upsert(batch, { onConflict: "date" })
        .select("date");

      if (error) {
        return NextResponse.json(
          { error: "Failed to upsert daily_metrics", details: error.message },
          { status: 500 }
        );
      }
      daysUpserted += data?.length ?? 0;
    }
  }

  let workoutsInserted = 0;
  if (workouts.length > 0) {
    const workoutDates = workouts.map((w) => w.date).sort();
    const minWorkoutDate = workoutDates[0];
    const maxWorkoutDate = workoutDates[workoutDates.length - 1];

    const existingKeys = new Set<string>();
    const PAGE_SIZE = 1000;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data: pageRows, error: pageErr } = await supabase
        .from("workouts")
        .select("date, type, duration_minutes")
        .gte("date", minWorkoutDate)
        .lte("date", maxWorkoutDate)
        .order("date", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (pageErr || !pageRows || pageRows.length === 0) break;
      for (const w of pageRows) {
        existingKeys.add(`${w.date}|${w.type}|${w.duration_minutes}`);
      }
      if (pageRows.length < PAGE_SIZE) break;
    }

    const newWorkouts = workouts.filter((w) => {
      const key = `${w.date}|${w.type}|${w.duration_minutes}`;
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });

    for (const batch of chunkArray(newWorkouts, BATCH_SIZE)) {
      const { data, error } = await supabase
        .from("workouts")
        .insert(batch)
        .select("id");

      if (error) {
        return NextResponse.json(
          { error: "Failed to insert workouts", details: error.message },
          { status: 500 }
        );
      }
      workoutsInserted += data?.length ?? 0;
    }
  }

  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/settings");

  return NextResponse.json({
    ok: true,
    daysUpserted,
    workoutsInserted,
    filesProcessed,
    dateRange:
      days.length > 0
        ? { from: days[0].date, to: days[days.length - 1].date }
        : null,
    warnings,
  });
}
