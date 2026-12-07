CREATE view vwPaymentPLAC as
(
	select cDate, advance as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from billmain
where cDate='01/03/2006'
and RType='Credit Card'
union all
	select CDate, 0 as CreditCard, advance as Cash, 0 as Cheque,0 as Discount
from billmain
where cDate='01/03/2006'
and RType='Cash'
union all
	select CDate,0 as CreditCard, 0 as Cash, advance as Cheque,0 as Discount
from billmain
where cDate='01/03/2006'
and RType='Cheque'
union all
	select CDate,cr as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from advance
where cDate='01/03/2006'
and Type='Credit Card'
union all
	select CDate,0 as CreditCard, cr as Cash, 0 as Cheque,0 as Discount
from advance
where cDate='01/03/2006'
and Type='Cash'
union all
	select CDate,0 as CreditCard, 0 as Cash, cr as Cheque,0 as Discount
from advance
where cDate='01/03/2006'
and Type='Cheque'
union all
	select CDate,amount as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from Telephone
where cDate='01/03/2006'
and Type='Credit Card'
union all
	select CDate,0 as CreditCard, amount as Cash, 0 as Cheque,0 as Discount
from Telephone
where cDate='01/03/2006'
and Type='Cash'
union all
	select CDate,0 as CreditCard, 0 as Cash, amount as Cheque,0 as Discount
from Telephone
where cDate='01/03/2006'
and Type='Cheque'
union all
	select CDate,cr as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from  Roomadv
where cDate='01/03/2006'
and Type='Credit Card'
union all
	select CDate,0 as CreditCard, cr as Cash, 0 as Cheque,0 as Discount
from  Roomadv
where cDate='01/03/2006'
and Type='Cash'
union all
	select CDate,0 as CreditCard, 0 as Cash, cr as Cheque,0 as Discount
from Roomadv
where cDate='01/03/2006'
and Type='Cheque'
union all
	select ArrivalDT as CDate, advance as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from checkinout
where ArrivalDT='01/03/2006'
and Type='Credit Card'
union all
	select ArrivalDT as CDate, 0 as CreditCard, advance as Cash, 0 as Cheque,0 as Discount
from checkinout
where ArrivalDT='01/03/2006'
and Type='Cash'
union all
	select ArrivalDT as CDate,0 as CreditCard, 0 as Cash, advance as Cheque,0 as Discount
from checkinout
where ArrivalDT='01/03/2006'
and Type='Cheque'
union all
	select CDate, rec as CreditCard, 0 as Cash, 0 as Cheque,0 as Discount
from vwcheckoutmain
where cdate='01/03/2006'
and RType='Credit Card'
union all
	select CDate, 0 as CreditCard, rec as Cash, 0 as Cheque, Discount
from vwcheckoutmain
where CDate='01/03/2006'
AND RType='Cash'
union all
	select CDate,0 as CreditCard, 0 as Cash, rec as Cheque, Discount
from vwcheckoutmain
where cdate='01/03/2006'
and RType='Cheque'
)

