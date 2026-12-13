<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreAccountRequest;
use App\Http\Requests\UpdateAccountRequest;
use App\Models\Account;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;

class AccountController extends Controller
{
    public function index (Request $request)
    {
        $this->authorize('viewany' ,   Account::class) ;
        return Inertia::render('Accounts' , [ "accounts" =>$request->user()->accounts()->latest()->get()]) ;
    }

    public function store ( StoreAccountRequest $request)
    {
        $this->authorize('create' , Account::class) ;
        $account  = $request->user()->accounts()->create($request->validated()) ;
        return redirect()->back()->with(['success' => true , 'message' => 'تم إنشاء الحساب بنجاح']) ;

    }

    public function update (UpdateAccountRequest $request , Account $account )
    {
        $this->authorize('update' , $account) ;
        $account = $account->update($request->validated()) ;
        return redirect()->back()->with(['success' => true , 'message' => 'تم تحديث الحساب بنجاح']) ;
    }

    public function destroy (Request $request ,  Account $account )
    {
                $this->authorize('delete' , $account) ;
                $account = $account->delete() ;
                return redirect()->back()->with(['success' => true , 'message' => 'تم حذف الحساب بنجاح']) ;

    }


}
