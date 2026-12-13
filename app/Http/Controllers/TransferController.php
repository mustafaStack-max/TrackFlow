<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreTransferRequest;
use App\Http\Requests\UpdateTransferRequest;
use App\Models\Transfer;
use App\Services\TransferService;
use Exception;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;

class TransferController extends Controller
{
    public function __construct(
        protected TransferService $transferService,
    ) {}

    public function index(Request $request)
    {
        $user = $request->user();

        $transfers = $user->transfers()
            ->with(['fromAccount', 'toAccount'])
            ->orderByDesc('transfer_date')
            ->get()
            ->map(fn ($t) => [
                'id' => $t->id,
                'uuid' => $t->uuid,
                'from_account' => $t->fromAccount?->only(['id', 'name', 'type', 'color_hex']),
                'to_account' => $t->toAccount?->only(['id', 'name', 'type', 'color_hex']),
                'amount' => (float) $t->amount,
                'fee' => (float) ($t->fee ?: 0),
                'description' => $t->description,
                'transfer_date' => $t->transfer_date?->format('Y-m-d H:i'),
                'created_at' => $t->created_at?->diffForHumans(),
            ]);

        $accounts = $user->accounts()->orderBy('name')->get(['id', 'name', 'type', 'color_hex', 'balance']);

        return Inertia::render('Transfers', [
            'transfers' => $transfers,
            'accounts' => $accounts,
        ]);
    }

    public function store(StoreTransferRequest $request)
    {
        try {
            $this->transferService->create($request->user(), $request->validated());
        } catch (Exception $e) {
            return redirect()->back()->withErrors(['amount' => $e->getMessage()]);
        }

        return redirect()->back()->with([
            'success' => true,
            'message' => 'تم التحويل بنجاح.',
        ]);
    }

    public function update(UpdateTransferRequest $request, Transfer $transfer)
    {
        Gate::authorize('update', $transfer);

        try {
            $this->transferService->update($transfer, $request->validated());
        } catch (Exception $e) {
            return redirect()->back()->withErrors(['amount' => $e->getMessage()]);
        }

        return redirect()->back()->with([
            'success' => true,
            'message' => 'تم تعديل التحويل بنجاح.',
        ]);
    }

    public function destroy(Transfer $transfer)
    {
        Gate::authorize('delete', $transfer);

        try {
            $this->transferService->delete($transfer);
        } catch (Exception $e) {
            return redirect()->back()->withErrors(['amount' => $e->getMessage()]);
        }

        return redirect()->back()->with([
            'success' => true,
            'message' => 'تم حذف التحويل بنجاح.',
        ]);
    }
}
