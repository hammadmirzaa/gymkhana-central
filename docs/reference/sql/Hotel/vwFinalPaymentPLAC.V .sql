CREATE view vwFinalPaymentPLAC as
(
	select cdate,sum(CreditCard) as CreditCard,sum(Cash) as Cash,sum(Cheque)as Cheque,sum(Discount)as Discount
from vwPaymentPLAC group by Cdate
)

