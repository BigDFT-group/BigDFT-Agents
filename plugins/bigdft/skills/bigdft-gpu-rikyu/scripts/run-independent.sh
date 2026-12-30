#!/usr/bin/env bash
# One Slurm task owns one GPU and starts one local, single-rank BigDFT.
set -euo pipefail

mode=${1:-launch}
case "$mode" in
    launch)
        # Load the matching HPC-X module and BigDFT libraries before submission.
        command -v mpirun >/dev/null
        export OMP_NUM_THREADS=${SLURM_CPUS_PER_TASK:-16} OMP_PLACES=cores OMP_PROC_BIND=close
        export NVPL_BLAS_NUM_THREADS=1 NVPL_LAPACK_NUM_THREADS=1
        export CUDA_DEVICE_ORDER=PCI_BUS_ID OMPI_MCA_coll_ucc_enable=0
        unset BIGDFT_CUDA_PREINIT
        ulimit -s unlimited

        export FARM_SCRIPT
        FARM_SCRIPT=$(realpath "$0")
        export FARM_DIR="$PWD/independent-$SLURM_JOB_ID"
        mkdir "$FARM_DIR"
        # Each line names a prepared input directory and an absolute executable.
        cp "${FARM_MANIFEST:?set FARM_MANIFEST}" "$FARM_DIR/manifest.tsv"
        mapfile -t inputs < "$FARM_DIR/manifest.tsv"
        per_node=${FARM_GPUS_PER_NODE:-4}
        ranks=$((SLURM_JOB_NUM_NODES * per_node))
        if (( ${#inputs[@]} != ranks )); then
            echo "Expected $ranks input rows, got ${#inputs[@]}" >&2
            exit 2
        fi
        /usr/bin/time -f '%e' -o "$FARM_DIR/step-wall-seconds.txt" \
            srun --mpi=none --nodes="$SLURM_JOB_NUM_NODES" --ntasks="$ranks" --ntasks-per-node="$per_node" \
            --cpus-per-task="$OMP_NUM_THREADS" --gpus-per-task=1 --gpu-bind=single:1 \
            --cpu-bind=cores --distribution=block:block --kill-on-bad-exit=0 \
            bash "$FARM_SCRIPT" worker
        ;;
    worker)
        rank=${SLURM_PROCID:?}
        local_rank=${SLURM_LOCALID:?}
        run="$FARM_DIR/run-$rank"
        mkdir "$run"
        IFS=$'\t' read -r input binary < <(sed -n "$((rank + 1))p" "$FARM_DIR/manifest.tsv")
        cp -a "$input/." "$run/"
        cd "$run"
        visible=${CUDA_VISIBLE_DEVICES:?Slurm did not set a GPU mask}
        if [[ "$visible" == *,* ]]; then
            echo "Task $rank has more than one visible GPU: $visible" >&2
            exit 2
        fi
        printf 'task=%s local=%s host=%s gpu_mask=%s cpus=%s\n' "$rank" "$local_rank" \
            "$(hostname -s)" "$visible" "$(awk '/^Cpus_allowed_list:/ {print $2}' /proc/self/status)" \
            > placement.txt

        # Slurm restricts NVML visibility to this task's GPU.
        if [[ ${FARM_GPU_TRACE:-0} == 1 ]]; then
            nvidia-smi --query-compute-apps=pid,gpu_uuid --format=csv,noheader \
                --loop-ms=200 > gpu-processes.csv 2> gpu-processes.err &
            monitor=$!
            trap 'kill "$monitor" 2>/dev/null || true; wait "$monitor" 2>/dev/null || true' EXIT
        fi

        # Let Slurm place the shell, then keep its allocation metadata out of
        # the local MPI launcher so it starts an independent one-rank world.
        clear=()
        while IFS='=' read -r name _; do
            case "$name" in
                SLURM_*|PMI_*|PMIX_*|PRTE_*) clear+=(-u "$name") ;;
            esac
        done < <(env)
        /usr/bin/time -f '%e' -o wall-seconds.txt env "${clear[@]}" \
            mpirun --host localhost -np 1 --bind-to none \
            bash "$FARM_SCRIPT" run "$binary" > stdout.log 2>&1
        date +%s.%N > app-finished.txt
        ;;
    run)
        printf 'mpi_size=%s mpi_rank=%s app_pid=%s host=%s gpu_mask=%s cpus=%s\n' \
            "${OMPI_COMM_WORLD_SIZE:?}" "${OMPI_COMM_WORLD_RANK:?}" "$$" "$(hostname -s)" \
            "${CUDA_VISIBLE_DEVICES:?}" "$(awk '/^Cpus_allowed_list:/ {print $2}' /proc/self/status)" \
            > app-placement.txt
        date +%s.%N > app-started.txt
        exec "$2"
        ;;
    *) echo "Unknown mode: $mode" >&2; exit 2 ;;
esac
