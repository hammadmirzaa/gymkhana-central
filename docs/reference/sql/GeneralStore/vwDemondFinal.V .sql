CREATE view vwDemondFinal as 	
	select itemcode, sum(Qty)as Qty from vwDemond group by itemcode
