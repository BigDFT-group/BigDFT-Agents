# Independent one-GPU BigDFT runs on RIKYU

Use the [independent-run launcher](../scripts/run-independent.sh) to pack eight separate calculations onto a two-node allocation. Each Slurm worker owns one GPU, inherits a distinct CPU affinity mask, and runs a one-rank local MPI job in its own directory.

1. Prepare eight input directories with the usual BigDFT input files and pseudopotentials. Put one row per calculation in a tab-separated manifest. Each row contains the absolute input directory and absolute path to its BigDFT executable, with no header. Rows may reuse a directory or executable. The launcher copies each input into a separate run directory.
2. Load the matching MPI-capable NVIDIA HPC SDK module and make the BigDFT runtime libraries available. Leave the module and library environment set when submitting. Run from the project's data filesystem.

   ```bash
   module load nvhpc-hpcx-cuda13/26.9
   export SKILL_DIR=/absolute/shared/path/to/bigdft-gpu-rikyu  # FILL
   export RIKYU_ACCOUNT=your-allocation  # FILL
   export FARM_MANIFEST=/absolute/path/to/manifest.tsv  # FILL
   export FARM_GPU_TRACE=1  # Optional GPU UUID sampling for the first run
   sbatch --account="$RIKYU_ACCOUNT" --partition=gpu --nodes=2 \
     --ntasks-per-node=4 --gpus-per-node=4 --cpus-per-task=16 \
     --time=00:10:00 --wrap='bash "$SKILL_DIR/scripts/run-independent.sh"'
   ```

3. Inspect `independent-$SLURM_JOB_ID/run-N/app-placement.txt` for `mpi_size=1`, the app PID, and the CPU affinity mask. With tracing enabled, match each app PID to the physical GPU UUID in its `gpu-processes.csv`. All workers can report `gpu_mask=0` because Slurm isolates and renumbers each assigned GPU. Check that four unique UUIDs appear on each node, all logs have a final energy, and the step completed successfully.

The launcher uses `srun --mpi=none --gpus-per-task=1 --gpu-bind=single:1` for GPU-bound shells. Each worker clears the outer Slurm and MPI bootstrap variables for its local `mpirun --host localhost -np 1 --bind-to none`. CPU and GPU confinement remain in effect. For a one-GPU control, request one node, GPU, and task, use one manifest row, and set `FARM_GPUS_PER_NODE=1`.

## RIKYU verification

Job 744369 ran four CUDA HF calculations on eight waters (four wavefunction steps) and four OpenCL PBE calculations on 32 waters (six steps). Each rank used 16 CPU cores and a distinct physical GB200. The eight runs overlapped for 11.4 s and the complete step took 25.89 s.

| Calculation | Single-GPU control (job 744368) | Concurrent run time per copy (job 744369) |
| --- | ---: | ---: |
| CUDA HF, 8 waters | 11.34 s | 11.95–12.68 s |
| OpenCL PBE, 32 waters | 22.72 s | 23.39–25.29 s |

Final energies matched the single-GPU controls within 10⁻¹² Ha.

RIKYU job 744377 reran the packaged launcher and verified eight final energies and eight distinct GPU UUIDs.
