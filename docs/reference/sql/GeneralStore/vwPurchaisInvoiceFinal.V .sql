CREATE view vwPurchaisInvoiceFinal as
	select purID,sum(RecQty) as RecQty,sum(Reject) as Reject,sum(Qty) as qty,sum(amount) as Total_Amount,sum(discount) as discount,sum(OtherExpenses) as Other_Expenses,sum(net_amount) as NetAmount,sum(paid) as Paid,sum(LastBalance) as LastBalance from vwPurchaisInvoice group by purID
